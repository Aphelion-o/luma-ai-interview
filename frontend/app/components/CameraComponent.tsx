'use client';

import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';

import {
  FaceDetector,
  FilesetResolver,
  ObjectDetector,
} from '@mediapipe/tasks-vision';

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
const PHONE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite';

const SUSTAINED_VIOLATION_MS = 1500;

type LiveStatus =
  'OK' | 'LOADING' | 'LOOKING_AWAY' | 'NO_FACE_DETECTED' | 'MULTIPLE_FACES';

const LIVE_STATUS_STYLE: Record<
  LiveStatus,
  { label: string; className: string }
> = {
  OK: { label: 'Face detected', className: 'bg-emerald-500/90 text-white' },
  LOADING: {
    label: 'Starting camera…',
    className: 'bg-slate-700/90 text-slate-100',
  },
  LOOKING_AWAY: {
    label: 'Looking away',
    className: 'bg-amber-500/90 text-black',
  },
  NO_FACE_DETECTED: {
    label: 'No face detected',
    className: 'bg-red-600/90 text-white',
  },
  MULTIPLE_FACES: {
    label: 'Multiple faces',
    className: 'bg-red-600/90 text-white',
  },
};

function LiveStatusChip({ status }: { status: LiveStatus }) {
  const { label, className } = LIVE_STATUS_STYLE[status];
  return (
    <div
      className={`absolute top-2 left-2 flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium shadow ${className}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {label}
    </div>
  );
}
const WARNING_COOLDOWN_MS = 5000;

const CameraComponent = forwardRef<CameraComponentRef, CameraComponentProps>(
  ({ onCheatingDetected, isActive = true }, ref) => {
    const videoRef = useRef<HTMLVideoElement>(null);
    const streamRef = useRef<MediaStream | null>(null);
    const animationFrameRef = useRef<number | null>(null);
    const detectorRef = useRef<FaceDetector | null>(null);
    const phoneDetectorRef = useRef<ObjectDetector | null>(null);
    const phoneDetectionRef = useRef<{
      since: number | null;
      lastEmittedAt: number;
    }>({ since: null, lastEmittedAt: -Infinity });
    const lastPhoneCheckAtRef = useRef(0);
    const onCheatingDetectedRef = useRef(onCheatingDetected);
    const pendingViolationRef = useRef<{ type: string; since: number } | null>(
      null
    );
    const lastEmittedAtRef = useRef<Record<string, number>>({});

    const [faceDetector, setFaceDetector] = useState<FaceDetector | null>(null);
    const [isCameraInitialized, setIsCameraInitialized] = useState(false);
    const [liveStatus, setLiveStatus] = useState<LiveStatus>('OK');
    const liveStatusRef = useRef<LiveStatus>('OK');
    const updateLiveStatus = useCallback((next: LiveStatus) => {
      if (liveStatusRef.current === next) return;
      liveStatusRef.current = next;
      setLiveStatus(next);
    }, []);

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

      pendingViolationRef.current = null;
      phoneDetectionRef.current.since = null;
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

          try {
            const phoneDetector = await ObjectDetector.createFromOptions(
              vision,
              {
                baseOptions: { modelAssetPath: PHONE_MODEL_URL },
                runningMode: 'VIDEO',
                categoryAllowlist: ['cell phone'],
                scoreThreshold: 0.5,
                maxResults: 1,
              }
            );
            if (cancelled) {
              phoneDetector.close();
              return;
            }
            phoneDetectorRef.current = phoneDetector;
          } catch (error) {
            console.error('Error initializing phone object detector:', error);
          }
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
        if (phoneDetectorRef.current) {
          phoneDetectorRef.current.close();
          phoneDetectorRef.current = null;
        }
      };
    }, []);

    useEffect(() => {
      if (faceDetector && isActive) {
        startCamera();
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

        const lastEmitted =
          lastEmittedAtRef.current[violationType] ?? -Infinity;
        if (now - lastEmitted >= WARNING_COOLDOWN_MS) {
          lastEmittedAtRef.current[violationType] = now;
          onCheatingDetectedRef.current(violationType);
        }
      };

      const detectFaces = () => {
        if (
          faceDetector &&
          videoRef.current &&
          isCameraInitialized &&
          isActive
        ) {
          const video = videoRef.current;

          if (video.videoWidth === 0 || video.videoHeight === 0) {
            animationFrameRef.current = requestAnimationFrame(detectFaces);
            return;
          }

          {
            const now = performance.now();
            const detections = faceDetector.detectForVideo(
              video,
              now
            ).detections;

            let violationType: Exclude<LiveStatus, 'OK' | 'LOADING'> | null =
              null;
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
            updateLiveStatus(violationType ?? 'OK');

            const phoneDetector = phoneDetectorRef.current;
            if (phoneDetector && now - lastPhoneCheckAtRef.current >= 800) {
              lastPhoneCheckAtRef.current = now;
              try {
                const phoneDetected = phoneDetector
                  .detectForVideo(video, now)
                  .detections.some(detection =>
                    detection.categories.some(
                      category => category.categoryName === 'cell phone'
                    )
                  );
                const phoneState = phoneDetectionRef.current;
                if (phoneDetected) {
                  phoneState.since ??= now;
                  if (
                    now - phoneState.since >= SUSTAINED_VIOLATION_MS &&
                    now - phoneState.lastEmittedAt >= WARNING_COOLDOWN_MS
                  ) {
                    phoneState.lastEmittedAt = now;
                    onCheatingDetectedRef.current('PHONE_DETECTED');
                  }
                } else {
                  phoneState.since = null;
                }
              } catch (error) {
                console.error('Phone object detection failed:', error);
                phoneDetector.close();
                phoneDetectorRef.current = null;
              }
            }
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
    }, [faceDetector, isCameraInitialized, isActive, updateLiveStatus]);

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
        <LiveStatusChip status={isCameraInitialized ? liveStatus : 'LOADING'} />
      </div>
    );
  }
);

CameraComponent.displayName = 'CameraComponent';

export default CameraComponent;
