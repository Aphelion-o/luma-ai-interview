"use client";
import React, { useRef, useEffect, useState, useImperativeHandle, forwardRef } from "react";
import {
  FaceDetector,
  FilesetResolver,
  FaceDetectorResult,
} from "@mediapipe/tasks-vision";

interface CameraComponentProps {
  onCheatingDetected: (event: string) => void;
  isActive?: boolean; // New prop to control camera state
}

export interface CameraComponentRef {
  stopCamera: () => void;
  startCamera: () => void;
}

const CameraComponent = forwardRef<CameraComponentRef, CameraComponentProps>(({
  onCheatingDetected,
  isActive = true,
}, ref) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const [faceDetector, setFaceDetector] = useState<FaceDetector | null>(null);
  const [isCameraInitialized, setIsCameraInitialized] = useState(false);

  const stopCamera = () => {
    // Stop video stream
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        track.stop();
      });
      streamRef.current = null;
    }

    // Clear video source
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }

    // Cancel animation frame
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }

    // Clear canvas
    if (canvasRef.current) {
      const ctx = canvasRef.current.getContext("2d");
      if (ctx) {
        ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
      }
    }

    setIsCameraInitialized(false);
  };

  const startCamera = async () => {
    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia && faceDetector) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { width: 640, height: 480 },
        });
        
        streamRef.current = stream;
        
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.addEventListener("loadeddata", () => {
            setIsCameraInitialized(true);
          });
        }
      } catch (error) {
        console.error("Error accessing camera:", error);
        onCheatingDetected("CAMERA_ACCESS_DENIED");
      }
    }
  };

  // Expose methods to parent component
  useImperativeHandle(ref, () => ({
    stopCamera,
    startCamera,
  }));

  useEffect(() => {
    const initMediaPipe = async () => {
      try {
        const vision = await FilesetResolver.forVisionTasks(
          "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm"
        );
        const detector = await FaceDetector.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: `https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite`,
            delegate: "GPU",
          },
          runningMode: "VIDEO",
        });
        setFaceDetector(detector);
      } catch (error) {
        console.error("Error initializing MediaPipe:", error);
      }
    };
    initMediaPipe();

    return () => {
      if (faceDetector) {
        faceDetector.close();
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
  }, [faceDetector, isActive, onCheatingDetected]);

  useEffect(() => {
    const detectFaces = async () => {
      if (
        faceDetector &&
        videoRef.current &&
        canvasRef.current &&
        isCameraInitialized &&
        isActive
      ) {
        const video = videoRef.current;

        if (video.videoWidth === 0 || video.videoHeight === 0) {
          if (isActive && isCameraInitialized) {
            animationFrameRef.current = requestAnimationFrame(detectFaces);
          }
          return;
        }

        const canvas = canvasRef.current;
        const ctx = canvas.getContext("2d");

        if (ctx) {
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;

          const detections = faceDetector.detectForVideo(
            video,
            performance.now()
          ).detections;

          ctx.clearRect(0, 0, canvas.width, canvas.height);

          if (detections.length > 1) {
            onCheatingDetected("MULTIPLE_FACES");
          } else if (detections.length === 0) {
            onCheatingDetected("NO_FACE_DETECTED");
          } else {
            const face = detections[0];
            // Simple check for looking away
            const eye = face.keypoints.find(k => k.label === 'right_eye' || k.label === 'left_eye');
            if (eye && eye.x < video.videoWidth * 0.3 || eye && eye.x > video.videoWidth * 0.7) {
                onCheatingDetected("LOOKING_AWAY");
            }
          }

          // Draw bounding boxes for debugging
          detections.forEach((detection) => {
            ctx.strokeStyle = "#FF0000";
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
  }, [faceDetector, onCheatingDetected, isCameraInitialized, isActive]);

  if (!isActive) {
    return null; // Don't render anything when camera is inactive
  }

  return (
    <div className="relative w-full h-full">
      <video ref={videoRef} autoPlay playsInline className="w-full h-full object-cover" />
      <canvas ref={canvasRef} className="absolute top-0 left-0 w-full h-full" />
    </div>
  );
});

CameraComponent.displayName = "CameraComponent";

export default CameraComponent;