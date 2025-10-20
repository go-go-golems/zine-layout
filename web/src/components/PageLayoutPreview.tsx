import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { Asset, ImageLayoutViewportResult } from '../api';

export interface PageLayoutResolvedSettings {
  pageWidthIn: number;
  pageHeightIn: number;
  dpi: number;
  marginTopIn: number;
  marginRightIn: number;
  marginBottomIn: number;
  marginLeftIn: number;
  positioningMode: 'fill' | 'snap' | 'absolute';
  isSpread: boolean;
  gutterWidthIn: number;
  gutterOverlapIn: number;
  imageXIn?: number;
  imageYIn?: number;
  imageWidthIn?: number;
  imageHeightIn?: number;
  borderEnabled: boolean;
  borderColor?: string | null;
  borderType?: string | null;
}

interface PageLayoutPreviewProps {
  asset?: Asset | null;
  settings?: PageLayoutResolvedSettings | null;
  layoutResult?: ImageLayoutViewportResult | null;
  className?: string;
  maxSizePx?: number;
  minHeightPx?: number;
  isComputing?: boolean;
  onCanvasReady?: (canvas: HTMLCanvasElement | null) => void;
}

type ImageState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; element: HTMLImageElement }
  | { status: 'error'; message: string };

const baseClasses =
  'bg-white border-2 border-gray-400 shadow-lg flex items-center justify-center p-4';

const debug = (label: string, payload?: unknown) => {
  if (!import.meta.env.DEV) return;
  if (payload !== undefined) {
    console.debug(`[PageLayoutPreview] ${label}`, payload);
  } else {
    console.debug(`[PageLayoutPreview] ${label}`);
  }
};

export const PageLayoutPreview: React.FC<PageLayoutPreviewProps> = ({
  asset,
  settings,
  layoutResult,
  className,
  maxSizePx = 540,
  minHeightPx = 320,
  isComputing = false,
  onCanvasReady,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [imageState, setImageState] = useState<ImageState>({ status: 'idle' });

  const geometry = useMemo(() => {
    if (!settings) return null;
    const dpi = settings.dpi > 0 ? settings.dpi : 300;
    const pageWidthPx = Math.max(1, Math.round(settings.pageWidthIn * dpi));
    const pageHeightPx = Math.max(1, Math.round(settings.pageHeightIn * dpi));
    const marginTop = Math.max(0, Math.round(settings.marginTopIn * dpi));
    const marginRight = Math.max(0, Math.round(settings.marginRightIn * dpi));
    const marginBottom = Math.max(0, Math.round(settings.marginBottomIn * dpi));
    const marginLeft = Math.max(0, Math.round(settings.marginLeftIn * dpi));

    const contentWidth = Math.max(0, pageWidthPx - marginLeft - marginRight);
    const contentHeight = Math.max(0, pageHeightPx - marginTop - marginBottom);

    return {
      dpi,
      pageWidthPx,
      pageHeightPx,
      marginTop,
      marginRight,
      marginBottom,
      marginLeft,
      contentRect: {
        x: marginLeft,
        y: marginTop,
        w: contentWidth,
        h: contentHeight,
      },
    };
  }, [settings]);

  useEffect(() => {
    if (!asset) {
      setImageState({ status: 'idle' });
      return;
    }
    const imageUrl = asset.url;
    if (!imageUrl) {
      setImageState({ status: 'error', message: 'Asset URL unavailable' });
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.decoding = 'async';
    setImageState({ status: 'loading' });
    img.onload = () => {
      if (cancelled) return;
      debug('image-load-success', {
        assetId: asset.id,
        naturalWidth: img.naturalWidth,
        naturalHeight: img.naturalHeight,
      });
      setImageState({ status: 'ready', element: img });
    };
    img.onerror = () => {
      if (cancelled) return;
      setImageState({
        status: 'error',
        message: 'Failed to load asset for page preview',
      });
    };
    img.src = imageUrl;
    debug('image-load-start', { assetId: asset.id, url: imageUrl });
    return () => {
      cancelled = true;
      img.onload = null;
      img.onerror = null;
    };
  }, [asset?.id, asset?.url]);

  useEffect(() => {
    if (!geometry) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const {
      pageWidthPx,
      pageHeightPx,
      marginTop,
      marginRight,
      marginBottom,
      marginLeft,
      contentRect,
    } = geometry;

    const dpr = window.devicePixelRatio || 1;
    const scaledWidth = Math.max(1, Math.round(pageWidthPx * dpr));
    const scaledHeight = Math.max(1, Math.round(pageHeightPx * dpr));
    if (canvas.width !== scaledWidth || canvas.height !== scaledHeight) {
      canvas.width = scaledWidth;
      canvas.height = scaledHeight;
    }
    canvas.style.width = '100%';
    canvas.style.height = '100%';

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Background
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, pageWidthPx, pageHeightPx);

    // Margins (light gray)
    ctx.fillStyle = '#f3f4f6';
    if (marginTop > 0) ctx.fillRect(0, 0, pageWidthPx, marginTop);
    if (marginBottom > 0)
      ctx.fillRect(0, pageHeightPx - marginBottom, pageWidthPx, marginBottom);
    if (marginLeft > 0) ctx.fillRect(0, 0, marginLeft, pageHeightPx);
    if (marginRight > 0)
      ctx.fillRect(pageWidthPx - marginRight, 0, marginRight, pageHeightPx);

    // Content outline (dashed gray)
    ctx.save();
    ctx.setLineDash([6, 4]);
    ctx.strokeStyle = '#d1d5db';
    ctx.lineWidth = 1;
    ctx.strokeRect(contentRect.x + 0.5, contentRect.y + 0.5, Math.max(0, contentRect.w - 1), Math.max(0, contentRect.h - 1));
    ctx.restore();

    // Spread center line indicator (subtle, just shows it's a spread)
    if (settings?.isSpread) {
      const centerX = pageWidthPx / 2;
      ctx.save();
      ctx.strokeStyle = '#d1d5db';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(centerX, marginTop);
      ctx.lineTo(centerX, pageHeightPx - marginBottom);
      ctx.stroke();
      ctx.restore();
    }

    // Draw image if available
    if (imageState.status === 'ready' && imageState.element) {
      const img = imageState.element;
      
      const srcRect = (() => {
      if (!layoutResult || !layoutResult.source_rect) {
        return {
          x: 0,
          y: 0,
          w: img.naturalWidth,
          h: img.naturalHeight,
        };
      }
      const rect = layoutResult.source_rect;
      const x = clamp(rect.x ?? 0, 0, img.naturalWidth);
      const y = clamp(rect.y ?? 0, 0, img.naturalHeight);
      const w = clamp(rect.w ?? img.naturalWidth, 0, img.naturalWidth - x);
      const h = clamp(rect.h ?? img.naturalHeight, 0, img.naturalHeight - y);
      return { x, y, w, h };
    })();

    const destination = (() => {
      if (!settings) {
        return {
          x: contentRect.x,
          y: contentRect.y,
          w: contentRect.w,
          h: contentRect.h,
        };
      }
      const mode = settings.positioningMode ?? 'fill';
      if (mode === 'absolute' && settings.imageWidthIn && settings.imageHeightIn) {
        const dx = Math.round(settings.imageXIn ? settings.imageXIn * geometry.dpi : 0);
        const dy = Math.round(settings.imageYIn ? settings.imageYIn * geometry.dpi : 0);
        const dw = Math.round(settings.imageWidthIn * geometry.dpi);
        const dh = Math.round(settings.imageHeightIn * geometry.dpi);
        return {
          x: dx,
          y: dy,
          w: Math.max(0, dw),
          h: Math.max(0, dh),
        };
      }
      if (mode === 'snap' && layoutResult?.target_rect) {
        const rect = layoutResult.target_rect;
        return {
          x: rect.x ?? contentRect.x,
          y: rect.y ?? contentRect.y,
          w: rect.w ?? contentRect.w,
          h: rect.h ?? contentRect.h,
        };
      }
      // fill behaviour (cover content rect)
      const scaleX = contentRect.w > 0 ? contentRect.w / srcRect.w : 1;
      const scaleY = contentRect.h > 0 ? contentRect.h / srcRect.h : 1;
      const scale = Math.max(scaleX, scaleY);
      const dw = srcRect.w * scale;
      const dh = srcRect.h * scale;
      const dx = contentRect.x + (contentRect.w - dw) / 2;
      const dy = contentRect.y + (contentRect.h - dh) / 2;
      return {
        x: dx,
        y: dy,
        w: dw,
        h: dh,
      };
    })();

      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(
        img,
        srcRect.x,
        srcRect.y,
        Math.max(1, srcRect.w),
        Math.max(1, srcRect.h),
        destination.x,
        destination.y,
        Math.max(1, destination.w),
        Math.max(1, destination.h)
      );

      debug('draw-image', {
        assetId: asset?.id,
        srcRect,
        destination,
        positioningMode: settings?.positioningMode,
      });
    }

    // Draw template border if enabled (before red border)
    if (settings?.borderEnabled) {
      ctx.save();
      ctx.strokeStyle = settings.borderColor || '#000000';
      ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, pageWidthPx - 2, pageHeightPx - 2);
      ctx.restore();
    }

    // Draw content area boundary (red fill + border) - LAST, always on top to show placement zone
    ctx.save();
    // Semi-transparent red fill
    ctx.fillStyle = 'rgba(239, 68, 68, 0.08)'; // red-500 with 8% opacity
    ctx.fillRect(contentRect.x, contentRect.y, contentRect.w, contentRect.h);
    
    // Solid red border on top
    ctx.strokeStyle = '#ef4444'; // red-500
    ctx.lineWidth = 3;
    ctx.setLineDash([]);
    ctx.strokeRect(
      contentRect.x + 1.5,
      contentRect.y + 1.5,
      contentRect.w - 3,
      contentRect.h - 3
    );
    ctx.restore();

    debug('draw-complete', {
      assetId: asset?.id,
      pageWidthPx,
      pageHeightPx,
      contentRect,
      hasImage: imageState.status === 'ready',
      positioningMode: settings?.positioningMode,
    });
  }, [asset?.id, geometry, imageState, layoutResult, settings]);

  // Notify parent when canvas is ready or updated (after rendering)
  useEffect(() => {
    if (onCanvasReady && canvasRef.current) {
      onCanvasReady(canvasRef.current);
    }
  }, [onCanvasReady, geometry, imageState]);

  const combinedClassName = [baseClasses, className].filter(Boolean).join(' ');
  const containerStyle: React.CSSProperties = {
    minHeight: minHeightPx,
  };
  const geometryStyle: React.CSSProperties = geometry
    ? {
        maxWidth: `${Math.max(160, Math.min(maxSizePx, geometry.pageWidthPx))}px`,
        aspectRatio: `${geometry.pageWidthPx} / ${geometry.pageHeightPx}`,
      }
    : {};

  if (!settings) {
    return (
      <div className={combinedClassName} style={containerStyle}>
        <div className="text-gray-400 text-center space-y-1">
          <div className="text-3xl">⚙️</div>
          <p className="text-xs">Page settings unavailable</p>
        </div>
      </div>
    );
  }

  // If no asset provided, render page structure only (no error state)
  const hasAsset = Boolean(asset);

  if (hasAsset && (imageState.status === 'loading' || isComputing)) {
    return (
      <div className={combinedClassName} style={containerStyle}>
        <div className="text-gray-500 text-center space-y-1">
          <div className="text-3xl">⏳</div>
          <p className="text-xs">{isComputing ? 'Updating preview…' : 'Loading asset…'}</p>
        </div>
      </div>
    );
  }

  if (hasAsset && imageState.status === 'error') {
    return (
      <div className={combinedClassName} style={containerStyle}>
        <div className="text-red-500 text-center space-y-1">
          <div className="text-3xl">⚠️</div>
          <p className="text-xs">{imageState.message}</p>
        </div>
      </div>
    );
  }

  if (!geometry) {
    return (
      <div className={combinedClassName} style={containerStyle}>
        <div className="text-gray-400 text-center space-y-1">
          <div className="text-3xl">ℹ️</div>
          <p className="text-xs">Cannot resolve page dimensions</p>
        </div>
      </div>
    );
  }

  return (
    <div className={combinedClassName} style={containerStyle}>
      <div className="w-full" style={geometryStyle}>
        <canvas ref={canvasRef} className="block w-full h-full" />
      </div>
    </div>
  );
};

function clamp(value: number, min: number, max: number) {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

