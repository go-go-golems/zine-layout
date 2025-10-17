import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { Asset, ImageLayoutComputation, ImageLayoutRect } from '../api';

type ImageState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; element: HTMLImageElement }
  | { status: 'error'; message: string };

interface ImageLayoutViewportPreviewProps {
  asset?: Asset | null;
  computation?: ImageLayoutComputation | null;
  className?: string;
  maxSizePx?: number;
  minHeightPx?: number;
  isComputing?: boolean;
}

interface DerivedGeometry {
  pageWidthPx: number;
  pageHeightPx: number;
  displayWidthPx: number;
  displayHeightPx: number;
  scaleDown: number;
  canvasRect: ImageLayoutRect;
  targetRect: ImageLayoutRect;
  sourceRect: ImageLayoutRect;
  marginTop: number;
  marginRight: number;
  marginBottom: number;
  marginLeft: number;
}

const baseContainerClasses =
  'bg-white border-2 border-gray-400 shadow-lg flex items-center justify-center p-4';

const debugLog = (label: string, payload?: unknown) => {
  if (!import.meta.env.DEV) return;
  if (payload !== undefined) {
    console.debug(`[ImageLayoutViewportPreview] ${label}`, payload);
  } else {
    console.debug(`[ImageLayoutViewportPreview] ${label}`);
  }
};

export const ImageLayoutViewportPreview: React.FC<ImageLayoutViewportPreviewProps> = ({
  asset,
  computation,
  className,
  maxSizePx = 480,
  minHeightPx = 320,
  isComputing = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [imageState, setImageState] = useState<ImageState>({ status: 'idle' });

  const geometry = useMemo<DerivedGeometry | null>(() => {
    if (!computation) {
      return null;
    }
    const { settings, result } = computation;
    if (!settings || !result) {
      return null;
    }

    const dpi = settings.dpi > 0 ? settings.dpi : 300;
    let widthIn = settings.paper_width_in;
    let heightIn = settings.paper_height_in;
    const orientation =
      typeof settings.orientation === 'string'
        ? settings.orientation.trim().toLowerCase()
        : '';
    if (orientation === 'landscape' && widthIn < heightIn) {
      [widthIn, heightIn] = [heightIn, widthIn];
    } else if (orientation === 'portrait' && widthIn > heightIn) {
      [widthIn, heightIn] = [heightIn, widthIn];
    }

    const pageWidthPx = Math.max(1, Math.round(widthIn * dpi));
    const pageHeightPx = Math.max(1, Math.round(heightIn * dpi));

    const canvasRect: ImageLayoutRect = result.canvas_rect ?? {
      x: 0,
      y: 0,
      w: pageWidthPx,
      h: pageHeightPx,
    };
    const targetRect: ImageLayoutRect = result.target_rect ?? {
      x: 0,
      y: 0,
      w: pageWidthPx,
      h: pageHeightPx,
    };
    const sourceRect: ImageLayoutRect = result.source_rect ?? {
      x: 0,
      y: 0,
      w: pageWidthPx,
      h: pageHeightPx,
    };

    const marginLeft = Math.max(0, canvasRect.x);
    const marginTop = Math.max(0, canvasRect.y);
    const marginRight = Math.max(0, pageWidthPx - (canvasRect.x + canvasRect.w));
    const marginBottom = Math.max(0, pageHeightPx - (canvasRect.y + canvasRect.h));

    const clampedMaxSize = Math.max(160, maxSizePx);
    const scaleDown = Math.min(1, clampedMaxSize / Math.max(pageWidthPx, pageHeightPx));
    const displayWidthPx = Math.max(1, Math.round(pageWidthPx * scaleDown));
    const displayHeightPx = Math.max(1, Math.round(pageHeightPx * scaleDown));
    return {
      pageWidthPx,
      pageHeightPx,
      displayWidthPx,
      displayHeightPx,
      scaleDown,
      canvasRect,
      targetRect,
      sourceRect,
      marginTop,
      marginRight,
      marginBottom,
      marginLeft,
    };
  }, [computation, maxSizePx]);

  useEffect(() => {
    if (!asset) {
      debugLog('asset-missing');
      setImageState({ status: 'idle' });
      return;
    }
    const imageUrl = asset.url;
    if (!imageUrl) {
      debugLog('asset-url-missing', { assetId: asset.id });
      setImageState({ status: 'error', message: 'Asset URL is unavailable' });
      return;
    }

    let cancelled = false;
    const img = new Image();
    img.decoding = 'async';

    debugLog('image-load-start', { assetId: asset.id, url: imageUrl });
    setImageState({ status: 'loading' });
    img.onload = () => {
      if (cancelled) return;
      debugLog('image-load-success', {
        assetId: asset.id,
        naturalWidth: img.naturalWidth,
        naturalHeight: img.naturalHeight,
      });
      setImageState({ status: 'ready', element: img });
    };
    img.onerror = () => {
      if (cancelled) return;
      debugLog('image-load-error', { assetId: asset.id, url: imageUrl });
      setImageState({
        status: 'error',
        message: 'Failed to load the asset image for preview',
      });
    };
    img.src = imageUrl;

    return () => {
      cancelled = true;
      img.onload = null;
      img.onerror = null;
    };
  }, [asset?.id, asset?.url]);

  useEffect(() => {
    if (!geometry) return;
    if (imageState.status !== 'ready') return;
    const imageEl = imageState.element;
    if (!imageEl) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { pageWidthPx, pageHeightPx, canvasRect, targetRect, sourceRect } = geometry;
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

    // Page background
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, pageWidthPx, pageHeightPx);

    // Margins
    if (geometry.marginTop > 0) {
      ctx.fillStyle = '#f3f4f6';
      ctx.fillRect(0, 0, pageWidthPx, geometry.marginTop);
    }
    if (geometry.marginBottom > 0) {
      ctx.fillStyle = '#f3f4f6';
      ctx.fillRect(0, pageHeightPx - geometry.marginBottom, pageWidthPx, geometry.marginBottom);
    }
    if (geometry.marginLeft > 0) {
      ctx.fillStyle = '#f3f4f6';
      ctx.fillRect(0, 0, geometry.marginLeft, pageHeightPx);
    }
    if (geometry.marginRight > 0) {
      ctx.fillStyle = '#f3f4f6';
      ctx.fillRect(pageWidthPx - geometry.marginRight, 0, geometry.marginRight, pageHeightPx);
    }

    // Canvas/content outline
    ctx.save();
    ctx.strokeStyle = '#d1d5db';
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, pageWidthPx - 1, pageHeightPx - 1);
    ctx.restore();

    if (geometry.marginTop > 0 || geometry.marginRight > 0 || geometry.marginBottom > 0 || geometry.marginLeft > 0) {
      ctx.save();
      ctx.setLineDash([6, 4]);
      ctx.strokeStyle = '#9ca3af';
      ctx.lineWidth = 1;
      ctx.strokeRect(canvasRect.x + 0.5, canvasRect.y + 0.5, Math.max(0, canvasRect.w - 1), Math.max(0, canvasRect.h - 1));
      ctx.restore();
    }

    // Draw the placed image
    if (sourceRect.w > 0 && sourceRect.h > 0 && targetRect.w > 0 && targetRect.h > 0) {
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(
        imageEl,
        sourceRect.x,
        sourceRect.y,
        sourceRect.w,
        sourceRect.h,
        targetRect.x,
        targetRect.y,
        targetRect.w,
        targetRect.h
      );
    }

    debugLog('draw-image', {
      assetId: asset?.id,
      image: {
        naturalWidth: imageEl.naturalWidth,
        naturalHeight: imageEl.naturalHeight,
      },
      page: {
        widthPx: pageWidthPx,
        heightPx: pageHeightPx,
      },
      canvasRect,
      targetRect,
      sourceRect,
    });
  }, [asset?.id, geometry, imageState]);

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    if (!computation) {
      debugLog('computation-missing');
      return;
    }
    debugLog('computation-received', {
      assetId: asset?.id,
      settings: computation.settings,
      result: computation.result,
    });
  }, [asset?.id, computation]);

  const combinedClassName = [baseContainerClasses, className].filter(Boolean).join(' ');
  const containerStyle: React.CSSProperties = {
    minHeight: minHeightPx,
  };

  if (!asset) {
    return (
      <div className={combinedClassName} style={containerStyle}>
        <div className="text-gray-400 text-center space-y-1">
          <div className="text-3xl">🖼️</div>
          <p className="text-xs">Select an asset to preview this template</p>
        </div>
      </div>
    );
  }

  if (!computation) {
    return (
      <div className={combinedClassName} style={containerStyle}>
        <div className="text-gray-500 text-center space-y-1">
          <div className="text-3xl">{isComputing ? '⏳' : 'ℹ️'}</div>
          <p className="text-xs">
            {isComputing ? 'Computing layout…' : 'Waiting for layout computation'}
          </p>
        </div>
      </div>
    );
  }

  if (imageState.status === 'loading') {
    return (
      <div className={combinedClassName} style={containerStyle}>
        <div className="text-gray-500 text-center space-y-1">
          <div className="text-3xl">📥</div>
          <p className="text-xs">Loading asset image…</p>
        </div>
      </div>
    );
  }

  if (imageState.status === 'error') {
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
        <div className="text-gray-500 text-center space-y-1">
          <div className="text-3xl">ℹ️</div>
          <p className="text-xs">Layout geometry is unavailable</p>
        </div>
      </div>
    );
  }

  return (
    <div className={combinedClassName} style={containerStyle}>
      <div
        className="w-full"
        style={{
          maxWidth: `${geometry.displayWidthPx}px`,
          maxHeight: `${geometry.displayHeightPx}px`,
          aspectRatio: geometry.pageWidthPx && geometry.pageHeightPx
            ? `${geometry.pageWidthPx} / ${geometry.pageHeightPx}`
            : undefined,
        }}
      >
        <canvas ref={canvasRef} className="block w-full h-full" />
      </div>
    </div>
  );
};
