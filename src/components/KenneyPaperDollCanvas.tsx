import React, { useEffect, useRef } from "react";
import {
  buildPaperDollSpriteStack,
  DEFAULT_PAPER_DOLL,
  sanitizePaperDoll,
} from "../engine/kenneyCatalog";
import { useKenneyAssets } from "../services/kenneyAssets";
import type { CharacterPaperDoll } from "../engine/types";

interface KenneyPaperDollCanvasProps {
  paperDoll?: CharacterPaperDoll | null;
  size?: number;
  className?: string;
  testId?: string;
  label?: string;
}

export const KenneyPaperDollCanvas: React.FC<KenneyPaperDollCanvasProps> = ({
  paperDoll,
  size = 64,
  className = "",
  testId,
  label = "Character paper-doll preview",
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const { sheets } = useKenneyAssets();

  const cleanDoll = sanitizePaperDoll(paperDoll || DEFAULT_PAPER_DOLL);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = false;

    const charSheet = sheets.characters;
    if (!charSheet) {
      // Crisp vector silhouette fallback before sheet loads
      ctx.fillStyle = "#222936";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = "#d9a65c";
      ctx.fillRect(
        Math.round(canvas.width * 0.34),
        Math.round(canvas.height * 0.2),
        Math.round(canvas.width * 0.32),
        Math.round(canvas.height * 0.25),
      );
      ctx.fillRect(
        Math.round(canvas.width * 0.28),
        Math.round(canvas.height * 0.48),
        Math.round(canvas.width * 0.44),
        Math.round(canvas.height * 0.36),
      );
      return;
    }

    const stack = buildPaperDollSpriteStack(cleanDoll);
    for (const layer of stack.layers) {
      ctx.drawImage(
        charSheet,
        layer.rect.x,
        layer.rect.y,
        layer.rect.w,
        layer.rect.h,
        0,
        0,
        canvas.width,
        canvas.height,
      );
    }
  }, [cleanDoll, sheets.characters, size]);

  return (
    <canvas
      ref={canvasRef}
      width={size}
      height={size}
      data-testid={testId}
      data-kenney-ready={sheets.characters ? "true" : "false"}
      aria-label={label}
      className={`pixel-canvas block ${className}`}
      style={{ width: size, height: size, imageRendering: "pixelated" }}
    />
  );
};
