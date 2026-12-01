'use client';

import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';

import { FaceDetector, FilesetResolver } from '@mediapipe/tasks-vision';

interface CameraComponentProps {
  onCheatingDetected: (event: string) => void;
  isActive?: boolean;
}

export interface CameraComponentRef {
  stopCamera: () => void;
  startCamera: () => void;
}

const MEDIAPIPE_WASM_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/wasm';
const BLAZE_FACE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite';

const SUSTAINED_VIOLATION_MS = 1500;
const WARNING_COOLDOWN_MS = 5000;

const CameraComponent = forwardRef<CameraComponentRef, CameraComponentProps>(
  ({ onCheatingDetected, isActive = true }, ref) => {
    const videoRef = useRef<HTMLVideoElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const streamRef = useRef<MediaStream | null>(null);
    const animationFrameRef = useRef<number | null>(null);
    const detectorRef = useRef<FaceDetector | null>(null);
    const onCheatingDetectedRef = useRef(onCheatingDetected);
    const pendingViolationRef = useRef<{ type: string; since: number } | null>(
      null
    );
    const lastEmittedAtRef = useRef<Record<string, number>>({});

    const [faceDetector, setFaceDetector] = useState<FaceDetector | null>(null);
    const [isCameraInitialized, setIsCameraInitialized] = useState(false);

    useEffect(() => {
      onCheatingDetectedRef.current = onCheatingDetected;
    }, [onCheatingDetected]);

    const stopCamera = useCallback(() => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(track => {
          track.stop();
        });
        streamRef.current = null;
      }

      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }

      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
        animationFrameRef.current = null;
      }

      if (canvasRef.current) {
        const ctx = canvasRef.current.getContext('2d');
        if (ctx) {
          ctx.clearRect(
            0,
            0,
            canvasRef.current.width,
            canvasRef.current.height
          );
        }
      }

      pendingViolationRef.current = null;
      setIsCameraInitialized(false);
    }, []);

    const startCamera = useCallback(async () => {
      if (
        navigator.mediaDevices &&
        navigator.mediaDevices.getUserMedia &&
        detectorRef.current
      ) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            video: { width: 640, height: 480 },
          });

          streamRef.current = stream;

          if (videoRef.current) {
            videoRef.current.srcObject = stream;
            videoRef.current.onloadeddata = () => {
              setIsCameraInitialized(true);
            };
          }
        } catch (error) {
          console.error('Error accessing camera:', error);
          onCheatingDetectedRef.current('CAMERA_ACCESS_DENIED');
        }
      }
    }, []);

    useImperativeHandle(
      ref,
      () => ({
        stopCamera,
        startCamera,
      }),
      [stopCamera, startCamera]
    );

    useEffect(() => {
      let cancelled = false;

      const initMediaPipe = async () => {
        try {
          const vision =
            await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL);
          const detector = await FaceDetector.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath: BLAZE_FACE_MODEL_URL,
              delegate: 'GPU',
            },
            runningMode: 'VIDEO',
          });

          if (cancelled) {
            detector.close();
            return;
          }

          detectorRef.current = detector;
          setFaceDetector(detector);
        } catch (error) {
          console.error('Error initializing MediaPipe:', error);
        }
      };

      initMediaPipe();

      return () => {
        cancelled = true;
        if (detectorRef.current) {
          detectorRef.current.close();
          detectorRef.current = null;
        }
      };
    }, []);

    useEffect(() => {
      if (faceDetector && isActive) {
        startCamera();
      } else if (!isActive) {
        stopCamera();
      }

      return () => {
        stopCamera();
      };
    }, [faceDetector, isActive, startCamera, stopCamera]);

    useEffect(() => {
      const emitIfSustained = (violationType: string | null, now: number) => {
        if (!violationType) {
          pendingViolationRef.current = null;
          return;
        }

        const pending = pendingViolationRef.current;
        if (!pending || pending.type !== violationType) {
          pendingViolationRef.current = { type: violationType, since: now };
          return;
        }

        if (now - pending.since < SUSTAINED_VIOLATION_MS) {
          return;
        }

        const lastEmitted = lastEmittedAtRef.current[violationType] ?? 0;
        if (now - lastEmitted >= WARNING_COOLDOWN_MS) {
          lastEmittedAtRef.current[violationType] = now;
          onCheatingDetectedRef.current(violationType);
        }
      };

      const detectFaces = () => {
        if (
          faceDetector &&
          videoRef.current &&
          canvasRef.current &&
          isCameraInitialized &&
          isActive
        ) {
          const video = videoRef.current;

          if (video.videoWidth === 0 || video.videoHeight === 0) {
            animationFrameRef.current = requestAnimationFrame(detectFaces);
            return;
          }

          const canvas = canvasRef.current;
          const ctx = canvas.getContext('2d');

          if (ctx) {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;

            const now = performance.now();
            const detections = faceDetector.detectForVideo(
              video,
              now
            ).detections;

            ctx.clearRect(0, 0, canvas.width, canvas.height);

            let violationType: string | null = null;
            if (detections.length > 1) {
              violationType = 'MULTIPLE_FACES';
            } else if (detections.length === 0) {
              violationType = 'NO_FACE_DETECTED';
            } else {
              const face = detections[0];
              // MediaPipe FaceDetector keypoints are normalized to [0, 1]; boundingBox is in pixels.
              const eye =
                face.keypoints.find(
                  k => k.label === 'right_eye' || k.label === 'left_eye'
                ) ?? face.keypoints[0];
              const box = face.boundingBox;
              const centerXRatio = box
                ? (box.originX + box.width / 2) / video.videoWidth
                : (eye?.x ?? 0.5);

              if (
                (eye && (eye.x < 0.2 || eye.x > 0.8)) ||
                centerXRatio < 0.2 ||
                centerXRatio > 0.8
              ) {
                violationType = 'LOOKING_AWAY';
              }
            }

            emitIfSustained(violationType, now);

            detections.forEach(detection => {
              if (!detection.boundingBox) return;
              ctx.strokeStyle = '#FF0000';
              ctx.lineWidth = 2;
              ctx.strokeRect(
                detection.boundingBox.originX,
                detection.boundingBox.originY,
                detection.boundingBox.width,
                detection.boundingBox.height
              );
            });
          }
        }

        if (isActive && isCameraInitialized) {
          animationFrameRef.current = requestAnimationFrame(detectFaces);
        }
      };

      if (isCameraInitialized && isActive) {
        detectFaces();
      }

      return () => {
        if (animationFrameRef.current) {
          cancelAnimationFrame(animationFrameRef.current);
          animationFrameRef.current = null;
        }
      };
    }, [faceDetector, isCameraInitialized, isActive]);

    if (!isActive) {
      return null;
    }

    return (
      <div className="relative w-full h-full">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          className="w-full h-full object-cover"
        />
        <canvas
          ref={canvasRef}
          className="absolute top-0 left-0 w-full h-full"
        />
      </div>
    );
  }
);

CameraComponent.displayName = 'CameraComponent';

export default CameraComponent;
