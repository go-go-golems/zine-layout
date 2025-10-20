import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import {
  useGetImageLayoutTemplatesQuery,
  useCreateImageLayoutTemplateMutation,
  useCreateGlobalImageLayoutTemplateMutation,
  useUpdateImageLayoutTemplateMutation,
  useDeleteImageLayoutTemplateMutation,
  useGetAssetsQuery,
  useGetLaidOutImagesQuery,
  useCreateLaidOutImageMutation,
  useUpdateLaidOutImageMutation,
  useDeleteLaidOutImageMutation,
  useGetImageSequencesQuery,
  type ImageLayoutTemplate,
  type LaidOutImage,
  type ImageLayoutViewportSettings,
  type ImageLayoutComputation,
  type Asset,
} from '../../api';
import { Button, Card, CardBody, CardHeader, Input } from '../../components/ui';
import { SliderInput } from '../../components/SliderInput';
import { ImageLayoutViewportPreview } from '../../components/ImageLayoutViewportPreview';
import { AnchorGrid } from '../../components/AnchorGrid';

interface ImageLayoutsTabProps {
  projectId: string;
}

const PAPER_SIZES = {
  'Letter': { width: 8.5, height: 11 },
  '8x10': { width: 8, height: 10 },
  '5x7': { width: 5, height: 7 },
  '4x6': { width: 4, height: 6 },
  'A4': { width: 8.27, height: 11.69 },
  'Square 8x8': { width: 8, height: 8 },
  'Custom': { width: 8, height: 10 },
};

const ASPECT_RATIOS = {
  'None': null,
  '1:1 (Square)': 1,
  '2:3 (Portrait)': 2 / 3,
  '3:2 (Landscape)': 3 / 2,
  '4:5 (Portrait)': 4 / 5,
  '16:9 (Widescreen)': 16 / 9,
  '9:16 (Story)': 9 / 16,
};

type LaidOutPreviewEntry = {
  status: 'loading' | 'ready' | 'error';
  updatedAt?: string;
  version: string;
};

type LaidOutPreviewStateMap = Record<string, LaidOutPreviewEntry>;

const defaultSettings = (): Partial<ImageLayoutViewportSettings> => ({
  paper_width_in: 8,
  paper_height_in: 10,
  dpi: 300,
  orientation: 'portrait' as const,
  margin_top_in: 0.5,
  margin_right_in: 0.5,
  margin_bottom_in: 0.5,
  margin_left_in: 0.5,
  crop_to_fill: true,
  crop_ratio: null,
  user_scale: 1,
  position_x: 0,
  position_y: 0,
  units: 'normalized' as const,
  anchor_preset: 'middle-center',
  export: {
    format: 'png',
    quality: 90,
    background: 'white',
    filename_template: '{name}-{panel}.{ext}',
    out_dir: './out',
  },
});

export const ImageLayoutsTab: React.FC<ImageLayoutsTabProps> = ({ projectId }) => {
  const templatesQuery = useGetImageLayoutTemplatesQuery({ projectId });
  const assetsQuery = useGetAssetsQuery({ projectId });
  const laidOutImagesQuery = useGetLaidOutImagesQuery({ projectId });
  const sequencesQuery = useGetImageSequencesQuery({ projectId });

  const [createTemplate] = useCreateImageLayoutTemplateMutation();
  const [createGlobalTemplate] = useCreateGlobalImageLayoutTemplateMutation();
  const [updateTemplate] = useUpdateImageLayoutTemplateMutation();
  const [deleteTemplate] = useDeleteImageLayoutTemplateMutation();

  const [createLaidOutImage] = useCreateLaidOutImageMutation();
  const [updateLaidOutImage] = useUpdateLaidOutImageMutation();
  const [deleteLaidOutImage] = useDeleteLaidOutImageMutation();

  // Template Editor State
  const [isCreating, setIsCreating] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<ImageLayoutTemplate | null>(null);
  const [previewAssetId, setPreviewAssetId] = useState<string>('');
  const [previewLaidOutImageId, setPreviewLaidOutImageId] = useState<string | null>(null);

  // Template Form State
  const [templateName, setTemplateName] = useState('');
  const [templateDescription, setTemplateDescription] = useState('');
  const [isGlobal, setIsGlobal] = useState(false);
  const [paperSize, setPaperSize] = useState<keyof typeof PAPER_SIZES>('8x10');
  const [paperWidth, setPaperWidth] = useState(8);
  const [paperHeight, setPaperHeight] = useState(10);
  const [dpi, setDpi] = useState(300);
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [uniformMargins, setUniformMargins] = useState(true);
  const [marginAll, setMarginAll] = useState(0.5);
  const [marginTop, setMarginTop] = useState(0.5);
  const [marginRight, setMarginRight] = useState(0.5);
  const [marginBottom, setMarginBottom] = useState(0.5);
  const [marginLeft, setMarginLeft] = useState(0.5);
  const [cropMode, setCropMode] = useState<'fill' | 'fit' | 'custom'>('fill');
  const [aspectRatio, setAspectRatio] = useState<keyof typeof ASPECT_RATIOS>('None');
  const [anchorPreset, setAnchorPreset] = useState('middle-center');

  // Laid-Out Images State
  const [selectedLaidOutId, setSelectedLaidOutId] = useState<string | null>(null);
  const [batchAssetSource, setBatchAssetSource] = useState<'assets' | 'sequence'>('assets');
  const [batchSequenceId, setBatchSequenceId] = useState('');
  const [batchTemplateId, setBatchTemplateId] = useState('');
  const [createAssetId, setCreateAssetId] = useState('');
  const [createTemplateId, setCreateTemplateId] = useState('');

  // Edit drawer state for laid-out image overrides
  const [editingLaidOutId, setEditingLaidOutId] = useState<string | null>(null);
  const [editUserScale, setEditUserScale] = useState(1);
  const [editPositionX, setEditPositionX] = useState(0);
  const [editPositionY, setEditPositionY] = useState(0);
  const [editingComputedPreview, setEditingComputedPreview] = useState<ImageLayoutComputation | null>(null);
  const [editingClientComputing, setEditingClientComputing] = useState(false);

  const [previewComputation, setPreviewComputation] = useState<ImageLayoutComputation | null>(null);
  const [previewStatus, setPreviewStatus] = useState<'idle' | 'computing' | 'error'>('idle');
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewImageVersion, setPreviewImageVersion] = useState<number>(0);
  const [forcePreviewNonce, setForcePreviewNonce] = useState<number>(0);
  const [previewRenderMode, setPreviewRenderMode] = useState<'client' | 'server'>('client');
  const previewLastAppliedKeyRef = useRef<string | null>(null);
  const previewRequestTokenRef = useRef<symbol | null>(null);
  const previewImageTimerRef = useRef<number | null>(null);
  const laidOutPreviewStateRef = useRef<LaidOutPreviewStateMap>({});
  const [laidOutPreviewState, setLaidOutPreviewState] = useState<LaidOutPreviewStateMap>({});
  const overrideAutoUpdateTimerRef = useRef<number | null>(null);
  const overrideInitializedRef = useRef(false);

  const templates = useMemo(() => templatesQuery.data ?? [], [templatesQuery.data]);
  const assets = useMemo(() => assetsQuery.data ?? [], [assetsQuery.data]);
  const laidOutImages = useMemo(() => laidOutImagesQuery.data ?? [], [laidOutImagesQuery.data]);
  const sequences = useMemo(() => sequencesQuery.data ?? [], [sequencesQuery.data]);

  const resolveAssetWithUrl = useCallback(
    (asset?: Asset | null) => {
      if (!asset) return null;
      const fallbackUrl = `/projects/${encodeURIComponent(projectId)}/images/${asset.filename}`;
      const url = asset.url && asset.url.trim() !== '' ? asset.url : fallbackUrl;
      return { ...asset, url };
    },
    [projectId]
  );

  const previewAsset = useMemo(
    () => assets.find((a) => a.id === previewAssetId),
    [assets, previewAssetId]
  );

  const previewAssetForViewport = useMemo(() => {
    return resolveAssetWithUrl(previewAsset);
  }, [previewAsset, resolveAssetWithUrl]);

  const PreviewModeToggle: React.FC<{ size?: 'sm' | 'md' }> = ({ size = 'md' }) => {
    const padding =
      size === 'sm'
        ? 'px-2 py-1 text-[11px]'
        : 'px-3 py-1.5 text-xs';
    const baseButtonClasses = 'font-medium focus:outline-none transition-colors';
    const activeClasses = 'bg-primary-600 text-white';
    const inactiveClasses = 'bg-white text-gray-600 hover:bg-gray-100';
    return (
      <div className="inline-flex rounded-md border border-gray-300 bg-white shadow-sm" role="group" aria-label="Preview mode toggle">
        <button
          type="button"
          className={`${padding} ${baseButtonClasses} ${previewRenderMode === 'client' ? activeClasses : inactiveClasses}`}
          onClick={() => setPreviewRenderMode('client')}
          aria-pressed={previewRenderMode === 'client'}
        >
          Client (HTML)
        </button>
        <button
          type="button"
          className={`${padding} ${baseButtonClasses} border-l border-gray-200 ${previewRenderMode === 'server' ? activeClasses : inactiveClasses}`}
          onClick={() => setPreviewRenderMode('server')}
          aria-pressed={previewRenderMode === 'server'}
        >
          Server (PNG)
        </button>
      </div>
    );
  };

  const isTemplateEditorActive = isCreating || Boolean(editingTemplate);

  const buildSettingsFromForm = useCallback((): Record<string, unknown> => {
    const settings: Record<string, unknown> = {
      paper_width_in: paperWidth,
      paper_height_in: paperHeight,
      dpi,
      orientation,
      margin_top_in: uniformMargins ? marginAll : marginTop,
      margin_right_in: uniformMargins ? marginAll : marginRight,
      margin_bottom_in: uniformMargins ? marginAll : marginBottom,
      margin_left_in: uniformMargins ? marginAll : marginLeft,
      crop_to_fill: cropMode === 'fill',
      crop_ratio: ASPECT_RATIOS[aspectRatio],
      units: 'normalized',
      anchor_preset: anchorPreset,
      export: {
        format: 'png',
        quality: 90,
        background: 'white',
        filename_template: '{name}-{panel}.{ext}',
        out_dir: './out',
      },
    };
    return settings;
  }, [
    paperWidth,
    paperHeight,
    dpi,
    orientation,
    uniformMargins,
    marginAll,
    marginTop,
    marginRight,
    marginBottom,
    marginLeft,
    cropMode,
    aspectRatio,
    anchorPreset,
  ]);

  const previewTemplateId = useMemo(() => {
    if (editingTemplate) return editingTemplate.id;
    return templates.length > 0 ? templates[0]!.id : null;
  }, [editingTemplate, templates]);

  const getLaidOutImagePreviewUrl = useCallback(
    (imageId: string, variant: 'thumbnail' | 'full' | 'combined' = 'thumbnail') => {
      const params = new URLSearchParams();
      if (variant) {
        params.set('variant', variant);
      }
      const entry = laidOutPreviewState[imageId];
      if (entry?.version) {
        params.set('v', entry.version);
      }
      const query = params.toString();
      const suffix = query ? `?${query}` : '';
      return `/api/laid-out-images/${encodeURIComponent(imageId)}/preview${suffix}`;
    },
    [laidOutPreviewState]
  );

  const previewOverrides = useMemo(() => {
    const settings = buildSettingsFromForm();
    return settings as Partial<ImageLayoutViewportSettings>;
  }, [buildSettingsFromForm]);

  const previewRequestKey = useMemo(() => {
    if (!previewAssetId || !previewTemplateId) return '';
    return JSON.stringify({
      assetId: previewAssetId,
      templateId: previewTemplateId,
      overrides: previewOverrides,
    });
  }, [previewAssetId, previewTemplateId, previewOverrides]);

  const previewResult = previewComputation?.result ?? null;
  const formatRect = useCallback(
    (rect?: { x: number; y: number; w: number; h: number } | null) => {
      if (!rect) return '—';
      const x = Math.round(rect.x ?? 0);
      const y = Math.round(rect.y ?? 0);
      const w = Math.round(rect.w ?? 0);
      const h = Math.round(rect.h ?? 0);
      return `${w} × ${h} px @ (${x}, ${y})`;
    },
    []
  );

  const previewImageUrl = previewLaidOutImageId
    ? getLaidOutImagePreviewUrl(previewLaidOutImageId, 'full')
    : '';
  const previewImageSrc =
    previewImageUrl && previewImageVersion
      ? `${previewImageUrl}${previewImageUrl.includes('?') ? '&' : '?'}v=${previewImageVersion}`
      : previewImageUrl;

  useEffect(() => {
    return () => {
      if (previewImageTimerRef.current) {
        window.clearTimeout(previewImageTimerRef.current);
        previewImageTimerRef.current = null;
      }
      if (overrideAutoUpdateTimerRef.current) {
        window.clearTimeout(overrideAutoUpdateTimerRef.current);
        overrideAutoUpdateTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    previewLastAppliedKeyRef.current = null;
    setPreviewComputation(null);
    setPreviewStatus('idle');
    setPreviewError(null);
    setPreviewImageVersion(0);
    if (previewImageTimerRef.current) {
      window.clearTimeout(previewImageTimerRef.current);
      previewImageTimerRef.current = null;
    }
    setPreviewLaidOutImageId(null);
  }, [previewAssetId, previewTemplateId]);

  useEffect(() => {
    if (!isTemplateEditorActive || !previewAssetId || !previewTemplateId) {
      setPreviewComputation(null);
      setPreviewStatus('idle');
      setPreviewError(null);
      previewLastAppliedKeyRef.current = null;
    }
  }, [isTemplateEditorActive, previewAssetId, previewTemplateId]);

  const schedulePreviewImageRefresh = useCallback(() => {
    if (previewImageTimerRef.current) {
      window.clearTimeout(previewImageTimerRef.current);
    }
    previewImageTimerRef.current = window.setTimeout(() => {
      setPreviewImageVersion(Date.now());
      previewImageTimerRef.current = null;
    }, 600);
  }, []);

  const ensurePreviewRecord = useCallback(
    async (overrides: Partial<ImageLayoutViewportSettings>) => {
      if (!previewAssetId) {
        throw new Error('Select an asset to preview');
      }
      if (!previewTemplateId) {
        throw new Error('A template is required to compute the preview');
      }

      if (previewLaidOutImageId) {
        const updated = await updateLaidOutImage({
          id: previewLaidOutImageId,
          overrides,
        }).unwrap();
        setPreviewLaidOutImageId(updated.id);
        return updated;
      }

      const created = await createLaidOutImage({
        projectId,
        assetId: previewAssetId,
        templateId: previewTemplateId,
        overrides,
      }).unwrap();
      setPreviewLaidOutImageId(created.id);
      return created;
    },
    [
      createLaidOutImage,
      previewAssetId,
      previewLaidOutImageId,
      previewTemplateId,
      projectId,
      updateLaidOutImage,
    ]
  );

  useEffect(() => {
    if (!isTemplateEditorActive) return;
    if (!previewAssetId || !previewTemplateId) return;
    if (!previewRequestKey) return;

    if (previewLastAppliedKeyRef.current === previewRequestKey) {
      return;
    }

    let cancelled = false;
    const requestToken = Symbol('preview');
    previewRequestTokenRef.current = requestToken;

    if (previewImageTimerRef.current) {
      window.clearTimeout(previewImageTimerRef.current);
      previewImageTimerRef.current = null;
    }

    const timeout = window.setTimeout(async () => {
      if (cancelled) return;
      try {
        setPreviewStatus('computing');
        setPreviewError(null);
        const record = await ensurePreviewRecord(previewOverrides);
        if (previewRequestTokenRef.current !== requestToken || cancelled) return;
        previewLastAppliedKeyRef.current = previewRequestKey;
        setPreviewComputation(record.result ?? null);
        setPreviewStatus('idle');
        schedulePreviewImageRefresh();
      } catch (err) {
        if (previewRequestTokenRef.current !== requestToken || cancelled) return;
        const message =
          err instanceof Error ? err.message : 'Failed to update preview';
        setPreviewError(message);
        setPreviewStatus('error');
      }
    }, 200);

    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
    };
  }, [
    ensurePreviewRecord,
    forcePreviewNonce,
    isTemplateEditorActive,
    previewAssetId,
    previewOverrides,
    previewRequestKey,
    previewTemplateId,
    schedulePreviewImageRefresh,
  ]);

  useEffect(() => {
    setLaidOutPreviewState((prev) => {
      const next: LaidOutPreviewStateMap = {};
      let changed = false;
      const computeVersion = (updatedAt?: string) => {
        if (!updatedAt) return `${Date.now()}`;
        const parsed = Date.parse(updatedAt);
        return Number.isNaN(parsed) ? `${Date.now()}` : `${parsed}`;
      };
      const seen = new Set<string>();
      for (const image of laidOutImages) {
        seen.add(image.id);
        const updatedAt = image.updated_at ?? image.created_at ?? '';
        const prevEntry = prev[image.id];
        if (!prevEntry) {
          next[image.id] = {
            status: 'loading',
            updatedAt,
            version: computeVersion(updatedAt),
          };
          changed = true;
          continue;
        }
        if (prevEntry.updatedAt !== updatedAt) {
          next[image.id] = {
            status: 'loading',
            updatedAt,
            version: computeVersion(updatedAt),
          };
          changed = true;
          continue;
        }
        next[image.id] = prevEntry;
      }
      for (const id of Object.keys(prev)) {
        if (!seen.has(id)) {
          changed = true;
        }
      }
      if (!changed) {
        return prev;
      }
      laidOutPreviewStateRef.current = next;
      return next;
    });
  }, [laidOutImages]);

  useEffect(() => {
    if (!editingLaidOutId) {
      if (overrideAutoUpdateTimerRef.current) {
        window.clearTimeout(overrideAutoUpdateTimerRef.current);
        overrideAutoUpdateTimerRef.current = null;
      }
      overrideInitializedRef.current = false;
      setEditingComputedPreview(null);
      setEditingClientComputing(false);
      return;
    }
    if (!overrideInitializedRef.current) {
      overrideInitializedRef.current = true;
      return;
    }
    if (overrideAutoUpdateTimerRef.current) {
      window.clearTimeout(overrideAutoUpdateTimerRef.current);
    }
    const overridesPayload: Partial<ImageLayoutViewportSettings> = {
      user_scale: editUserScale,
      position_x: editPositionX,
      position_y: editPositionY,
    };
    overrideAutoUpdateTimerRef.current = window.setTimeout(async () => {
      setEditingClientComputing(true);
      setLaidOutPreviewState((prev) => {
        if (!editingLaidOutId) {
          return prev;
        }
        const next = {
          ...prev,
          [editingLaidOutId]: {
            status: 'loading',
            updatedAt: prev[editingLaidOutId]?.updatedAt,
            version: `${Date.now()}`,
          },
        } satisfies LaidOutPreviewStateMap;
        laidOutPreviewStateRef.current = next;
        return next;
      });
      try {
        const updated = await updateLaidOutImage({
          id: editingLaidOutId,
          overrides: overridesPayload,
        }).unwrap();
        setPreviewImageVersion(Date.now());
        if (updated?.id === editingLaidOutId) {
          setEditingComputedPreview(updated.result ?? null);
        }
        setEditingClientComputing(false);
      } catch (err) {
        console.error('Failed to auto-update laid-out image preview', err);
        setLaidOutPreviewState((prev) => {
          if (!editingLaidOutId) {
            return prev;
          }
          const next = {
            ...prev,
            [editingLaidOutId]: prev[editingLaidOutId]
              ? { ...prev[editingLaidOutId]!, status: 'error' }
              : {
                  status: 'error',
                  version: `${Date.now()}`,
                },
          } satisfies LaidOutPreviewStateMap;
          laidOutPreviewStateRef.current = next;
          return next;
        });
        setEditingClientComputing(false);
      }
    }, 400);

    return () => {
      if (overrideAutoUpdateTimerRef.current) {
        window.clearTimeout(overrideAutoUpdateTimerRef.current);
        overrideAutoUpdateTimerRef.current = null;
      }
    };
  }, [editingLaidOutId, editUserScale, editPositionX, editPositionY, updateLaidOutImage]);

  useEffect(() => {
    if (!editingLaidOutId) return;
    const editingImage = laidOutImages.find((img) => img.id === editingLaidOutId);
    setEditingComputedPreview(editingImage?.result ?? null);
    setEditingClientComputing(false);
  }, [editingLaidOutId, laidOutImages]);

  const resetForm = () => {
    setTemplateName('');
    setTemplateDescription('');
    setIsGlobal(false);
    setPaperSize('8x10');
    setPaperWidth(8);
    setPaperHeight(10);
    setDpi(300);
    setOrientation('portrait');
    setUniformMargins(true);
    setMarginAll(0.5);
    setMarginTop(0.5);
    setMarginRight(0.5);
    setMarginBottom(0.5);
    setMarginLeft(0.5);
    setCropMode('fill');
    setAspectRatio('None');
    setAnchorPreset('middle-center');
    setPreviewAssetId('');
    setPreviewLaidOutImageId(null);
  };

  const loadTemplateIntoForm = (template: ImageLayoutTemplate) => {
    setEditingTemplate(template);
    setTemplateName(template.name);
    setTemplateDescription(template.description ?? '');
    setIsGlobal(template.scope === 'global');

    const settings = template.settings as Partial<ImageLayoutViewportSettings>;
    setPaperWidth(settings.paper_width_in ?? 8);
    setPaperHeight(settings.paper_height_in ?? 10);
    setDpi(settings.dpi ?? 300);
    setOrientation(settings.orientation ?? 'portrait');
    setMarginTop(settings.margin_top_in ?? 0.5);
    setMarginRight(settings.margin_right_in ?? 0.5);
    setMarginBottom(settings.margin_bottom_in ?? 0.5);
    setMarginLeft(settings.margin_left_in ?? 0.5);
    setCropMode(settings.crop_to_fill ? 'fill' : 'fit');
    setAnchorPreset(settings.anchor_preset ?? 'middle-center');

    // Check if margins are uniform
    const allEqual =
      settings.margin_top_in === settings.margin_right_in &&
      settings.margin_top_in === settings.margin_bottom_in &&
      settings.margin_top_in === settings.margin_left_in;
    setUniformMargins(allEqual);
    if (allEqual) setMarginAll(settings.margin_top_in ?? 0.5);

    // Detect aspect ratio
    if (settings.crop_ratio) {
      const ratioEntry = Object.entries(ASPECT_RATIOS).find(
        ([_, val]) => val !== null && Math.abs(val - (settings.crop_ratio ?? 0)) < 0.01
      );
      if (ratioEntry) {
        setAspectRatio(ratioEntry[0] as keyof typeof ASPECT_RATIOS);
      } else {
        setAspectRatio('None');
      }
    } else {
      setAspectRatio('None');
    }
  };

  const handleCreateTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    const settings = buildSettingsFromForm();
    
    if (isGlobal) {
      await createGlobalTemplate({
        name: templateName || 'Untitled Template',
        description: templateDescription || undefined,
        settings,
      }).unwrap();
    } else {
      await createTemplate({
        projectId,
        name: templateName || 'Untitled Template',
        description: templateDescription || undefined,
        settings,
      }).unwrap();
    }
    
    setIsCreating(false);
    resetForm();
  };

  const handleUpdateTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTemplate) return;
    const settings = buildSettingsFromForm();
    await updateTemplate({
      templateId: editingTemplate.id,
      name: templateName || undefined,
      description: templateDescription || undefined,
      settings,
    }).unwrap();
    setEditingTemplate(null);
    resetForm();
  };

  const handleDeleteTemplate = async (template: ImageLayoutTemplate) => {
    const dependentImages = laidOutImages.filter((image) => image.template_id === template.id);
    const confirmMessage =
      dependentImages.length > 0
        ? `Template "${template.name}" is used by ${dependentImages.length} laid-out image(s). Deleting it will also remove those layouts. Continue?`
        : `Delete template "${template.name}"?`;
    if (!window.confirm(confirmMessage)) return;

    try {
      for (const image of dependentImages) {
        await deleteLaidOutImage({ id: image.id, projectId }).unwrap();
      }

      await deleteTemplate({
        templateId: template.id,
        scopeKey: template.project_id ?? 'global',
      }).unwrap();
      if (editingTemplate?.id === template.id) {
        setEditingTemplate(null);
        resetForm();
      }
    } catch (err) {
      console.error('Failed to delete template', err);
      alert('Unable to delete template. Please try again.');
    }
  };

  const handlePaperSizeChange = (size: keyof typeof PAPER_SIZES) => {
    setPaperSize(size);
    if (size !== 'Custom') {
      setPaperWidth(PAPER_SIZES[size].width);
      setPaperHeight(PAPER_SIZES[size].height);
    }
  };

  const handleUniformMarginsToggle = (checked: boolean) => {
    setUniformMargins(checked);
    if (checked) {
      setMarginAll(marginTop);
    }
  };

  const handleOrientationChange = (newOrientation: 'portrait' | 'landscape') => {
    if (orientation === newOrientation) return;
    // Swap width and height when switching orientation
    const temp = paperWidth;
    setPaperWidth(paperHeight);
    setPaperHeight(temp);
    setOrientation(newOrientation);
  };

  // Auto-select first template when templates load
  React.useEffect(() => {
    if (templates.length > 0 && !createTemplateId) {
      setCreateTemplateId(templates[0]!.id);
    }
  }, [templates, createTemplateId]);

  // Auto-select first asset for preview when template editor opens
  React.useEffect(() => {
    if ((isCreating || editingTemplate) && assets.length > 0 && !previewAssetId) {
      setPreviewAssetId(assets[0]!.id);
    }
  }, [isCreating, editingTemplate, assets, previewAssetId]);

  // Edit drawer handlers
  const handleEditLaidOut = (image: LaidOutImage) => {
    setEditingLaidOutId(image.id);
    const overrides = (image.overrides ?? {}) as Partial<ImageLayoutViewportSettings>;
    setEditUserScale(overrides.user_scale ?? 1);
    setEditPositionX(overrides.position_x ?? 0);
    setEditPositionY(overrides.position_y ?? 0);
    setEditingComputedPreview(image.result ?? null);
    setEditingClientComputing(false);
    overrideInitializedRef.current = false;
    if (overrideAutoUpdateTimerRef.current) {
      window.clearTimeout(overrideAutoUpdateTimerRef.current);
      overrideAutoUpdateTimerRef.current = null;
    }
  };

  const handleSaveEdit = async () => {
    if (!editingLaidOutId) return;
    const overridesPayload = {
      user_scale: editUserScale,
      position_x: editPositionX,
      position_y: editPositionY,
    } as Partial<ImageLayoutViewportSettings>;
    setLaidOutPreviewState((prev) => {
      if (!editingLaidOutId) {
        return prev;
      }
      const next = {
        ...prev,
        [editingLaidOutId]: {
          status: 'loading',
          updatedAt: prev[editingLaidOutId]?.updatedAt,
          version: `${Date.now()}`,
        },
      } satisfies LaidOutPreviewStateMap;
      laidOutPreviewStateRef.current = next;
      return next;
    });
    try {
      await updateLaidOutImage({
        id: editingLaidOutId,
        overrides: overridesPayload,
      }).unwrap();
      setPreviewImageVersion(Date.now());
    } catch (err) {
      console.error('Failed to save overrides', err);
      setLaidOutPreviewState((prev) => {
        if (!editingLaidOutId) {
          return prev;
        }
        const next = {
          ...prev,
          [editingLaidOutId]: prev[editingLaidOutId]
            ? { ...prev[editingLaidOutId]!, status: 'error' }
            : {
                status: 'error',
                version: `${Date.now()}`,
              },
        } satisfies LaidOutPreviewStateMap;
        laidOutPreviewStateRef.current = next;
        return next;
      });
      return;
    }
    setEditingLaidOutId(null);
  };

  const requestPreviewRefresh = useCallback(() => {
    if (!previewAssetId || !previewTemplateId) {
      setPreviewError('Select an asset and template to preview');
      setPreviewStatus('error');
      return;
    }
    // Force the effect to recompute even if the request key is unchanged.
    previewLastAppliedKeyRef.current = null;
    setPreviewStatus('computing');
    setPreviewError(null);
    setForcePreviewNonce((value) => value + 1);
  }, [previewAssetId, previewTemplateId]);

  return (
    <div className="space-y-8">
      {/* ═══ SECTION 1: Template Library ═══ */}
      <div>
        <div className="flex items-center justify-between mb-6">
          <div>
            <h2 className="text-2xl font-bold text-gray-900">Layout Templates</h2>
            <p className="text-sm text-gray-500 mt-1">
              Create reusable layout presets with visual controls
            </p>
          </div>
          <Button
            onClick={() => {
              if (isCreating || editingTemplate) {
                setIsCreating(false);
                setEditingTemplate(null);
                resetForm();
              } else {
                setIsCreating(true);
                resetForm();
                // Select first asset for preview if available
                if (assets.length > 0 && !previewAssetId) {
                  setPreviewAssetId(assets[0]!.id);
                }
              }
            }}
            variant={isCreating || editingTemplate ? 'secondary' : 'primary'}
          >
            {isCreating || editingTemplate ? 'Cancel' : '+ Create Template'}
          </Button>
        </div>

        {/* Template Grid */}
        {!isCreating && !editingTemplate && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {templates.map((template) => (
              <Card key={template.id}>
                <CardBody className="space-y-3">
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="text-xs uppercase tracking-wide text-gray-400 mb-1">
                        {template.scope === 'global' ? '🌐 Global' : '📁 Project'}
                      </p>
                      <h3 className="text-lg font-semibold text-gray-900">{template.name}</h3>
                    </div>
                  </div>
                  {template.description && (
                    <p className="text-sm text-gray-600">{template.description}</p>
                  )}
                  <div className="text-xs text-gray-500">
                    {(template.settings as any).paper_width_in ?? 8} ×{' '}
                    {(template.settings as any).paper_height_in ?? 10}" •{' '}
                    {(template.settings as any).dpi ?? 300} DPI
                  </div>
                  <div className="flex space-x-2 pt-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => loadTemplateIntoForm(template)}
                    >
                      Edit
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => handleDeleteTemplate(template)}
                    >
                      Delete
                    </Button>
                  </div>
                </CardBody>
              </Card>
            ))}
            {templates.length === 0 && (
              <div className="col-span-full text-center py-12 text-gray-500">
                <p className="text-sm">No templates yet. Create one to get started.</p>
              </div>
            )}
          </div>
        )}

        {/* Template Editor */}
        {(isCreating || editingTemplate) && (
          <Card>
            <CardHeader>
              <h3 className="text-xl font-semibold text-gray-900">
                {editingTemplate ? 'Edit Template' : 'Create Template'}
              </h3>
            </CardHeader>
            <CardBody>
              <form onSubmit={editingTemplate ? handleUpdateTemplate : handleCreateTemplate}>
                <div className="grid lg:grid-cols-2 gap-8">
                  {/* Left: Form Controls */}
                  <div className="space-y-6">
                    {/* Basic Info */}
                    <div className="space-y-4">
                      <Input
                        label="Template Name"
                        value={templateName}
                        onChange={(e) => setTemplateName(e.target.value)}
                        placeholder="e.g., 8×10 Portrait Crop"
                        required
                      />
                      <Input
                        label="Description (optional)"
                        value={templateDescription}
                        onChange={(e) => setTemplateDescription(e.target.value)}
                        placeholder="e.g., Full bleed portrait for book pages"
                      />

                      <div>
                        <label className="flex items-center space-x-2 text-sm font-medium text-gray-700">
                          <input
                            type="checkbox"
                            checked={isGlobal}
                            onChange={(e) => setIsGlobal(e.target.checked)}
                            className="rounded border-gray-300 text-primary-600 focus:ring-primary-500"
                          />
                          <span>Make this a global template (available to all projects)</span>
                        </label>
                      </div>
                    </div>

                    <hr className="border-gray-200" />

                    {/* Page Setup */}
                    <div className="space-y-4">
                      <h4 className="text-sm font-semibold text-gray-700 uppercase tracking-wide">
                        Page Setup
                      </h4>

                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                          Paper Size
                        </label>
                        <select
                          value={paperSize}
                          onChange={(e) =>
                            handlePaperSizeChange(e.target.value as keyof typeof PAPER_SIZES)
                          }
                          className="w-full border border-gray-300 rounded-md px-3 py-2 focus:border-primary-500 focus:ring-1 focus:ring-primary-500"
                        >
                          {Object.keys(PAPER_SIZES).map((size) => (
                            <option key={size} value={size}>
                              {size}
                            </option>
                          ))}
                        </select>
                      </div>

                      {paperSize === 'Custom' && (
                        <div className="grid grid-cols-2 gap-3">
                          <Input
                            label="Width (inches)"
                            type="number"
                            value={paperWidth}
                            onChange={(e) => setPaperWidth(parseFloat(e.target.value) || 8)}
                            step="0.1"
                            min="1"
                          />
                          <Input
                            label="Height (inches)"
                            type="number"
                            value={paperHeight}
                            onChange={(e) => setPaperHeight(parseFloat(e.target.value) || 10)}
                            step="0.1"
                            min="1"
                          />
                        </div>
                      )}

                      <SliderInput
                        label="DPI"
                        value={dpi}
                        onChange={setDpi}
                        min={72}
                        max={600}
                        step={1}
                      />

                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                          Orientation
                        </label>
                        <div className="flex space-x-3">
                          <button
                            type="button"
                            onClick={() => handleOrientationChange('portrait')}
                            className={`flex-1 py-2 px-4 rounded-md border-2 transition-all ${
                              orientation === 'portrait'
                                ? 'border-primary-600 bg-primary-50 text-primary-900'
                                : 'border-gray-300 bg-white text-gray-700 hover:border-primary-400'
                            }`}
                          >
                            Portrait ⬜
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOrientationChange('landscape')}
                            className={`flex-1 py-2 px-4 rounded-md border-2 transition-all ${
                              orientation === 'landscape'
                                ? 'border-primary-600 bg-primary-50 text-primary-900'
                                : 'border-gray-300 bg-white text-gray-700 hover:border-primary-400'
                            }`}
                          >
                            Landscape ▭
                          </button>
                        </div>
                      </div>
                    </div>

                    <hr className="border-gray-200" />

                    {/* Margins */}
                    <div className="space-y-4">
                      <h4 className="text-sm font-semibold text-gray-700 uppercase tracking-wide">
                        Margins
                      </h4>

                      <div>
                        <label className="flex items-center space-x-2 text-sm font-medium text-gray-700">
                          <input
                            type="checkbox"
                            checked={uniformMargins}
                            onChange={(e) => handleUniformMarginsToggle(e.target.checked)}
                            className="rounded border-gray-300 text-primary-600 focus:ring-primary-500"
                          />
                          <span>Uniform margins</span>
                        </label>
                      </div>

                      {uniformMargins ? (
                        <SliderInput
                          label="All Margins"
                          value={marginAll}
                          onChange={(val) => {
                            setMarginAll(val);
                            setMarginTop(val);
                            setMarginRight(val);
                            setMarginBottom(val);
                            setMarginLeft(val);
                          }}
                          min={0}
                          max={2}
                          step={0.05}
                          unit="in"
                        />
                      ) : (
                        <div className="grid grid-cols-2 gap-3">
                          <SliderInput
                            label="Top"
                            value={marginTop}
                            onChange={setMarginTop}
                            min={0}
                            max={2}
                            step={0.05}
                            unit="in"
                          />
                          <SliderInput
                            label="Right"
                            value={marginRight}
                            onChange={setMarginRight}
                            min={0}
                            max={2}
                            step={0.05}
                            unit="in"
                          />
                          <SliderInput
                            label="Bottom"
                            value={marginBottom}
                            onChange={setMarginBottom}
                            min={0}
                            max={2}
                            step={0.05}
                            unit="in"
                          />
                          <SliderInput
                            label="Left"
                            value={marginLeft}
                            onChange={setMarginLeft}
                            min={0}
                            max={2}
                            step={0.05}
                            unit="in"
                          />
                        </div>
                      )}
                    </div>

                    <hr className="border-gray-200" />

                    {/* Crop Settings */}
                    <div className="space-y-4">
                      <h4 className="text-sm font-semibold text-gray-700 uppercase tracking-wide">
                        Crop & Fit
                      </h4>

                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                          Crop Mode
                        </label>
                        <div className="space-y-2">
                          <label className="flex items-center space-x-2">
                            <input
                              type="radio"
                              checked={cropMode === 'fill'}
                              onChange={() => setCropMode('fill')}
                              className="text-primary-600 focus:ring-primary-500"
                            />
                            <span className="text-sm text-gray-700">
                              Fill (cover) - Crop to fill entire canvas
                            </span>
                          </label>
                          <label className="flex items-center space-x-2">
                            <input
                              type="radio"
                              checked={cropMode === 'fit'}
                              onChange={() => setCropMode('fit')}
                              className="text-primary-600 focus:ring-primary-500"
                            />
                            <span className="text-sm text-gray-700">
                              Fit (contain) - Show entire image with letterboxing
                            </span>
                          </label>
                        </div>
                      </div>

                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                          Aspect Ratio
                        </label>
                        <select
                          value={aspectRatio}
                          onChange={(e) =>
                            setAspectRatio(e.target.value as keyof typeof ASPECT_RATIOS)
                          }
                          className="w-full border border-gray-300 rounded-md px-3 py-2 focus:border-primary-500 focus:ring-1 focus:ring-primary-500"
                        >
                          {Object.keys(ASPECT_RATIOS).map((ratio) => (
                            <option key={ratio} value={ratio}>
                              {ratio}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <hr className="border-gray-200" />

                    {/* Anchor Preset */}
                    <div className="space-y-4">
                      <h4 className="text-sm font-semibold text-gray-700 uppercase tracking-wide">
                        Default Anchor Position
                      </h4>

                      <AnchorGrid value={anchorPreset} onChange={setAnchorPreset} />

                      <p className="text-xs text-gray-500 mt-2">
                        This sets the default anchor position for images. Fine-tune position and scale per image when editing laid-out images.
                      </p>
                    </div>

                    {/* Submit Buttons */}
                    <div className="flex justify-end space-x-3 pt-4">
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => {
                          setIsCreating(false);
                          setEditingTemplate(null);
                          resetForm();
                        }}
                      >
                        Cancel
                      </Button>
                      <Button type="submit">
                        {editingTemplate ? 'Save Changes' : 'Create Template'}
                      </Button>
                    </div>
                  </div>

                  {/* Right: Live Backend Preview */}
                  <div className="space-y-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        Preview Asset
                      </label>
                      <select
                        value={previewAssetId}
                        onChange={(e) => setPreviewAssetId(e.target.value)}
                        className="w-full border border-gray-300 rounded-md px-3 py-2 focus:border-primary-500 focus:ring-1 focus:ring-primary-500"
                      >
                        <option value="">Select an asset to preview...</option>
                        {assets.map((asset) => (
                          <option key={asset.id} value={asset.id}>
                            {asset.filename} ({asset.width}×{asset.height})
                          </option>
                        ))}
                      </select>
                      {previewAssetId && (
                        <div className="mt-2 space-y-2">
                          <Button
                            type="button"
                            size="sm"
                            className="w-full"
                            onClick={requestPreviewRefresh}
                          >
                            🔄 Refresh Preview Now
                          </Button>
                          <p className="text-xs text-gray-500 text-center">
                            Previews auto-update as you tweak settings. Use refresh to force a rerender if the image falls behind.
                          </p>
                        </div>
                      )}
                    </div>

                    {/* Preview Panel */}
                    <div className="border-2 border-gray-300 rounded-lg p-6 bg-gray-50 min-h-[500px] flex flex-col items-center justify-center">
                      {previewAssetId && previewTemplateId ? (
                        <div className="w-full space-y-4">
                          <div className="flex flex-col gap-3 text-sm sm:flex-row sm:items-center sm:justify-between">
                            <div className="flex items-center justify-between gap-3">
                              <span className="text-gray-600">
                                {previewAsset ? previewAsset.filename : 'Selected asset'}
                              </span>
                              <span
                                className={
                                  previewStatus === 'error'
                                    ? 'text-xs font-semibold text-red-600'
                                    : previewStatus === 'computing'
                                    ? 'text-xs font-semibold text-amber-600'
                                    : 'text-xs font-semibold text-green-600'
                                }
                              >
                                {previewStatus === 'computing'
                                  ? 'Computing…'
                                  : previewStatus === 'error'
                                  ? 'Preview failed'
                                  : 'Up to date'}
                              </span>
                            </div>
                            <div className="flex items-center justify-end gap-2 text-xs">
                              <span className="uppercase tracking-wide text-gray-400">Preview Mode</span>
                              <PreviewModeToggle size="sm" />
                            </div>
                          </div>
                          {previewError && (
                            <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md p-3">
                              {previewError}
                            </div>
                          )}
                          <div className="bg-white border-2 border-gray-400 shadow-lg flex items-center justify-center p-4 min-h-[320px]">
                            {previewRenderMode === 'client' ? (
                              <ImageLayoutViewportPreview
                                asset={previewAssetForViewport ?? null}
                                computation={previewComputation}
                                isComputing={previewStatus === 'computing'}
                                minHeightPx={320}
                              />
                            ) : previewLaidOutImageId ? (
                              <img
                                key={`${previewLaidOutImageId}-${previewImageVersion}`}
                                src={previewImageSrc}
                                alt="Backend-rendered preview"
                                className="max-w-full max-h-96 object-contain border border-gray-300 shadow-sm rounded"
                                onLoad={(event) => {
                                  const target = event.target as HTMLImageElement;
                                  target.style.display = 'block';
                                }}
                                onError={(e) => {
                                  const target = e.target as HTMLImageElement;
                                  target.style.display = 'none';
                                  target.parentElement!.innerHTML =
                                    '<div class="text-gray-400 text-center p-8"><div class="text-4xl mb-2">⏳</div><div class="text-sm">Rendering preview...</div><div class="text-xs mt-2">This may take a moment</div></div>';
                                }}
                              />
                            ) : (
                              <div className="text-gray-400 text-center space-y-1">
                                <div className="text-4xl">⏳</div>
                                <p className="text-xs">Preparing preview…</p>
                              </div>
                            )}
                          </div>
                          <p className="text-[11px] text-gray-500 text-center md:text-left">
                            {previewRenderMode === 'client'
                              ? 'Rendered instantly in-browser using the layout geometry.'
                              : 'PNG refreshes when the Go renderer completes.'}
                          </p>
                          <div className="text-sm text-gray-600 space-y-1">
                            <div className="flex justify-between">
                              <span>Paper</span>
                              <span className="font-medium">
                                {paperWidth}" × {paperHeight}" @ {dpi} DPI
                              </span>
                            </div>
                            {previewResult && (
                              <>
                                <div className="flex justify-between">
                                  <span>Canvas</span>
                                  <span className="font-medium">
                                    {Math.round(previewResult.canvas_rect.w)} ×{' '}
                                    {Math.round(previewResult.canvas_rect.h)} px
                                  </span>
                                </div>
                                <div className="flex justify-between">
                                  <span>Scale</span>
                                  <span className="font-medium">
                                    {previewResult.scale.toFixed(3)}×
                                  </span>
                                </div>
                              </>
                            )}
                          </div>
                          {previewResult ? (
                            <div className="bg-white border border-gray-200 rounded-lg p-4 space-y-3">
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-gray-600">
                                <div>
                                  <p className="uppercase tracking-wide text-gray-400 font-semibold">
                                    Mode
                                  </p>
                                  <p className="text-gray-900 font-medium">{previewResult.mode}</p>
                                </div>
                                <div>
                                  <p className="uppercase tracking-wide text-gray-400 font-semibold">
                                    Target
                                  </p>
                                  <p className="text-gray-900 font-medium">
                                    {formatRect(previewResult.target_rect)}
                                  </p>
                                </div>
                                <div>
                                  <p className="uppercase tracking-wide text-gray-400 font-semibold">
                                    Source Crop
                                  </p>
                                  <p className="text-gray-900 font-medium">
                                    {formatRect(previewResult.source_rect)}
                                  </p>
                                </div>
                                <div>
                                  <p className="uppercase tracking-wide text-gray-400 font-semibold">
                                    Canvas
                                  </p>
                                  <p className="text-gray-900 font-medium">
                                    {formatRect(previewResult.canvas_rect)}
                                  </p>
                                </div>
                              </div>
                              <details className="text-xs">
                                <summary className="cursor-pointer text-primary-600">
                                  View raw payload
                                </summary>
                                <pre className="mt-2 text-[11px] leading-4 bg-gray-900 text-green-200 rounded-md p-3 overflow-x-auto">
                                  {JSON.stringify(previewComputation, null, 2)}
                                </pre>
                              </details>
                            </div>
                          ) : (
                            <p className="text-xs text-gray-500">
                              Adjust template controls to generate a computation payload.
                            </p>
                          )}
                        </div>
                      ) : (
                        <div className="text-center text-gray-400">
                          <div className="text-6xl mb-4">📐</div>
                          <p className="text-sm mb-2">
                            {previewAssetId
                              ? 'Pick a template to initialise the preview renderer'
                              : 'Select an asset above to preview this template'}
                          </p>
                          <div className="mt-4 text-xs text-gray-500 max-w-xs">
                            All layout computation happens server-side using the backend algorithms
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </form>
            </CardBody>
          </Card>
        )}
      </div>

      {/* ═══ SECTION 2: Laid-Out Images ═══ */}
      <div>
        <div className="flex items-center justify-between mb-6">
          <div>
            <h2 className="text-2xl font-bold text-gray-900">
              Laid-Out Images ({laidOutImages.length})
            </h2>
            <p className="text-sm text-gray-500 mt-1">
              Apply templates to assets to create production-ready layouts
            </p>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs uppercase tracking-wide text-gray-400">Preview Mode</span>
            <PreviewModeToggle size="sm" />
          </div>
        </div>

        {/* Create Form - Always visible */}
        <Card className="mb-6">
          <CardHeader>
            <h3 className="text-lg font-semibold text-gray-900">Create New Laid-Out Image</h3>
          </CardHeader>
          <CardBody>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!createAssetId || !createTemplateId) {
                  alert('Select both asset and template');
                  return;
                }
                await createLaidOutImage({
                  projectId,
                  assetId: createAssetId,
                  templateId: createTemplateId,
                }).unwrap();
                setCreateAssetId('');
                // Keep createTemplateId selected for convenience
              }}
              className="space-y-6"
            >
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-3">
                  Select Asset
                </label>
                {assets.length === 0 ? (
                  <div className="p-4 bg-yellow-50 border border-yellow-200 rounded-lg">
                    <p className="text-sm text-yellow-800">
                      <strong>Note:</strong> You need to upload assets first before you can create laid-out images.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 max-h-96 overflow-y-auto border border-gray-200 rounded-lg p-3 bg-gray-50">
                    {assets.map((asset) => {
                      const isSelected = createAssetId === asset.id;
                      const assetUrl = asset.url ?? `/projects/${projectId}/images/${asset.filename}`;

                      return (
                        <div
                          key={asset.id}
                          onClick={() => setCreateAssetId(asset.id)}
                          className={`relative cursor-pointer border-2 rounded-lg p-2 transition-all ${
                            isSelected
                              ? 'border-primary-500 bg-primary-50 shadow-md'
                              : 'border-gray-300 bg-white hover:border-primary-300'
                          }`}
                        >
                          <div className="relative aspect-[4/3] bg-gray-100 rounded overflow-hidden flex items-center justify-center border border-gray-200 mb-2">
                            <img
                              src={assetUrl}
                              alt={asset.filename}
                              className="w-full h-full object-contain"
                              onError={(event) => {
                                (event.target as HTMLImageElement).style.display = 'none';
                              }}
                            />
                          </div>
                          <div className="space-y-1">
                            <p className="text-xs font-medium text-gray-900 truncate" title={asset.filename}>
                              {asset.filename}
                            </p>
                            <p className="text-[10px] text-gray-500">
                              {asset.width} × {asset.height}
                            </p>
                          </div>
                          {isSelected && (
                            <div className="absolute top-1 right-1 bg-primary-600 text-white rounded-full w-5 h-5 flex items-center justify-center text-xs font-bold">
                              ✓
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Template</label>
                <select
                  value={createTemplateId}
                  onChange={(e) => setCreateTemplateId(e.target.value)}
                  className="w-full border border-gray-300 rounded-md px-3 py-2 focus:border-primary-500 focus:ring-1 focus:ring-primary-500"
                  required
                >
                  <option value="">Select template...</option>
                  {templates.map((tpl) => (
                    <option key={tpl.id} value={tpl.id}>
                      {tpl.name} ({tpl.scope})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex justify-end">
                <Button type="submit" disabled={!createAssetId || !createTemplateId}>
                  Create Laid-Out Image
                </Button>
              </div>
            </form>
          </CardBody>
        </Card>

        {/* Batch Apply Section */}
        <Card className="mb-6">
          <CardHeader>
            <h3 className="text-lg font-semibold text-gray-900">Batch Apply Template</h3>
            <p className="text-sm text-gray-500 mt-1">
              Apply a template to multiple assets at once
            </p>
          </CardHeader>
          <CardBody>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!batchTemplateId) {
                  alert('Select a template');
                  return;
                }
                // TODO: Implement batch apply with progress indicator
                alert('Batch apply not yet implemented - coming soon!');
              }}
              className="grid md:grid-cols-4 gap-4 items-end"
            >
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Source</label>
                <select
                  value={batchAssetSource}
                  onChange={(e) => setBatchAssetSource(e.target.value as 'assets' | 'sequence')}
                  className="w-full border border-gray-300 rounded-md px-3 py-2 focus:border-primary-500 focus:ring-1 focus:ring-primary-500"
                >
                  <option value="assets">All Assets</option>
                  <option value="sequence">From Sequence</option>
                </select>
              </div>

              {batchAssetSource === 'sequence' && (
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Sequence
                  </label>
                  <select
                    value={batchSequenceId}
                    onChange={(e) => setBatchSequenceId(e.target.value)}
                    className="w-full border border-gray-300 rounded-md px-3 py-2 focus:border-primary-500 focus:ring-1 focus:ring-primary-500"
                  >
                    <option value="">Select sequence...</option>
                    {sequences.map((seq) => (
                      <option key={seq.id} value={seq.id}>
                        {seq.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Template</label>
                <select
                  value={batchTemplateId}
                  onChange={(e) => setBatchTemplateId(e.target.value)}
                  className="w-full border border-gray-300 rounded-md px-3 py-2 focus:border-primary-500 focus:ring-1 focus:ring-primary-500"
                >
                  <option value="">Select template...</option>
                  {templates.map((tpl) => (
                    <option key={tpl.id} value={tpl.id}>
                      {tpl.name} ({tpl.scope})
                    </option>
                  ))}
                </select>
              </div>

              <Button type="submit" disabled={!batchTemplateId}>
                Apply to All
              </Button>
            </form>
          </CardBody>
        </Card>

        {/* Laid-Out Images Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {laidOutImages.map((image) => {
            const asset = assets.find((a) => a.id === image.asset_id);
            const assetWithUrl = resolveAssetWithUrl(asset);
            const template = templates.find((t) => t.id === image.template_id);
            const computation = image.result ?? null;
            return (
              <div key={image.id} onClick={() => setSelectedLaidOutId(image.id)}>
                <Card
                  className={`cursor-pointer border-2 transition-all ${
                    selectedLaidOutId === image.id
                      ? 'border-primary-500 shadow-md'
                      : 'border-gray-200 hover:border-primary-300'
                  }`}
                >
                  <CardBody className="space-y-3">
                    {/* Preview */}
                    <div className="relative bg-gray-100 rounded overflow-hidden flex items-center justify-center border border-gray-200 min-h-[200px] max-h-[400px]">
                      {previewRenderMode === 'client' ? (
                        computation && assetWithUrl ? (
                          <ImageLayoutViewportPreview
                            asset={assetWithUrl}
                            computation={computation}
                            maxSizePx={400}
                            minHeightPx={0}
                            className="bg-transparent border-0 shadow-none p-0 w-full"
                          />
                        ) : (
                          <div className="text-gray-400 text-center text-xs space-y-1 p-4">
                            <div className="text-2xl">ℹ️</div>
                            <p>No layout result yet</p>
                          </div>
                        )
                      ) : (
                        <>
                          <img
                            key={`${image.id}-${laidOutPreviewState[image.id]?.version ?? ''}`}
                            src={getLaidOutImagePreviewUrl(image.id)}
                            alt={asset?.filename ?? 'Laid out image'}
                            className="max-w-full max-h-full object-contain"
                            onLoad={() =>
                              setLaidOutPreviewState((prev) => {
                                const next = {
                                  ...prev,
                                  [image.id]: prev[image.id]
                                    ? { ...prev[image.id]!, status: 'ready' }
                                    : {
                                        status: 'ready',
                                        version: `${Date.now()}`,
                                      },
                                } satisfies LaidOutPreviewStateMap;
                                laidOutPreviewStateRef.current = next;
                                return next;
                              })
                            }
                            onError={(e) => {
                              const target = e.target as HTMLImageElement;
                              target.style.visibility = 'hidden';
                              setLaidOutPreviewState((prev) => {
                                const next = {
                                  ...prev,
                                  [image.id]: prev[image.id]
                                    ? { ...prev[image.id]!, status: 'error' }
                                    : {
                                        status: 'error',
                                        version: `${Date.now()}`,
                                      },
                                } satisfies LaidOutPreviewStateMap;
                                laidOutPreviewStateRef.current = next;
                                return next;
                              });
                              if (asset) {
                                target.src =
                                  asset.url ?? `/projects/${projectId}/images/${asset.filename}`;
                                target.style.visibility = 'visible';
                                target.className =
                                  'max-w-full max-h-full object-contain border border-gray-300';
                              }
                            }}
                          />
                          {(() => {
                            if (previewRenderMode !== 'server') return null;
                            const status = laidOutPreviewState[image.id]?.status ?? 'loading';
                            if (status === 'ready') return null;
                            return (
                              <div className="absolute inset-0 flex items-center justify-center bg-gray-100 text-gray-500 text-xs">
                                {status === 'loading' ? (
                                  <div className="text-center space-y-1">
                                    <div className="text-2xl">⏳</div>
                                    <div>Rendering preview…</div>
                                  </div>
                                ) : (
                                  <div className="text-center space-y-1 text-gray-400">
                                    <div className="text-2xl">📐</div>
                                    <div>Preview not available</div>
                                  </div>
                                )}
                              </div>
                            );
                          })()}
                        </>
                      )}
                    </div>

                    <div>
                      <p className="text-sm font-semibold text-gray-900 truncate">
                        {asset?.filename ?? image.asset_id}
                      </p>
                      <p className="text-xs text-gray-500 truncate">
                        Template: {template?.name ?? image.template_id}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleEditLaidOut(image);
                        }}
                      >
                        Edit
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={(e) => {
                          e.stopPropagation();
                          const url = getLaidOutImagePreviewUrl(image.id, 'full');
                          window.open(url, '_blank');
                        }}
                      >
                        View
                      </Button>
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={async (e) => {
                          e.stopPropagation();
                          try {
                            const url = getLaidOutImagePreviewUrl(image.id, 'full');
                            const response = await fetch(url);
                            if (!response.ok) throw new Error('Failed to download image');
                            const blob = await response.blob();
                            const downloadUrl = window.URL.createObjectURL(blob);
                            const a = document.createElement('a');
                            a.href = downloadUrl;
                            a.download = `${asset?.filename ?? 'laid-out-image'}-${template?.name ?? 'layout'}.png`;
                            document.body.appendChild(a);
                            a.click();
                            document.body.removeChild(a);
                            window.URL.revokeObjectURL(downloadUrl);
                          } catch (err) {
                            console.error('Download failed', err);
                            alert('Failed to download image. Please try again.');
                          }
                        }}
                      >
                        Download
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (window.confirm('Delete this laid-out image?')) {
                            deleteLaidOutImage({ id: image.id, projectId }).unwrap();
                          }
                        }}
                      >
                        Delete
                      </Button>
                    </div>
                  </CardBody>
                </Card>
              </div>
            );
          })}
          {laidOutImages.length === 0 && (
            <div className="col-span-full text-center py-12 text-gray-500">
              <p className="text-sm">No laid-out images yet.</p>
              <p className="text-xs mt-2">
                Create a template above, then apply it to your assets.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* ═══ EDIT DRAWER for Laid-Out Image Overrides ═══ */}
      {editingLaidOutId && (() => {
        const editingImage = laidOutImages.find((img) => img.id === editingLaidOutId);
        const editingAsset = editingImage ? assets.find((a) => a.id === editingImage.asset_id) : null;
        const editingAssetForViewport = resolveAssetWithUrl(editingAsset);
        const editingTemplate = editingImage ? templates.find((t) => t.id === editingImage.template_id) : null;
        
        return (
          <div className="fixed inset-0 bg-black bg-opacity-50 z-50 flex items-end">
            <Card className="w-full max-h-[70vh] overflow-y-auto shadow-2xl border-t-4 border-primary-500 rounded-t-xl">
              <CardHeader>
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-xl font-semibold text-gray-900">Edit Laid-Out Image</h3>
                    {editingAsset && (
                      <p className="text-sm text-gray-500 mt-1">
                        {editingAsset.filename} • {editingTemplate?.name ?? 'Unknown Template'}
                      </p>
                    )}
                  </div>
                  <Button variant="secondary" size="sm" onClick={() => setEditingLaidOutId(null)}>
                    ✕ Close
                  </Button>
                </div>
              </CardHeader>
              <CardBody>
                <div className="grid lg:grid-cols-2 gap-6">
                  {/* Left: Preview Panel */}
                  <div className="bg-gray-50 p-6 rounded-lg flex items-center justify-center min-h-[400px]">
                    {editingImage ? (
                      <div className="w-full space-y-4">
                        <div className="grid gap-4 md:grid-cols-2">
                          <div className="space-y-2">
                            <div className="text-xs font-semibold uppercase tracking-wide text-gray-500 text-center md:text-left">
                              Client Preview (HTML)
                            </div>
                            <ImageLayoutViewportPreview
                              asset={editingAssetForViewport ?? null}
                              computation={editingComputedPreview}
                              minHeightPx={280}
                              maxSizePx={420}
                              isComputing={editingClientComputing}
                            />
                          </div>
                          <div className="space-y-2">
                            <div className="text-xs font-semibold uppercase tracking-wide text-gray-500 text-center md:text-left">
                              Server Preview (PNG)
                            </div>
                            <div className="relative bg-white border-2 border-gray-400 shadow-lg inline-flex items-center justify-center p-4 min-h-[280px]">
                              <img
                                key={`${editingImage.id}-${laidOutPreviewState[editingImage.id]?.version ?? previewImageVersion}`}
                                src={getLaidOutImagePreviewUrl(editingImage.id, 'full')}
                                alt="Preview with overrides"
                                className="max-w-sm max-h-72 object-contain border border-gray-300 shadow-sm rounded"
                                onError={(e) => {
                                  const target = e.target as HTMLImageElement;
                                  target.style.visibility = 'hidden';
                                  setLaidOutPreviewState((prev) => {
                                    const next = {
                                      ...prev,
                                      [editingImage.id]: prev[editingImage.id]
                                        ? { ...prev[editingImage.id]!, status: 'error' }
                                        : {
                                            status: 'error',
                                            version: `${Date.now()}`,
                                          },
                                    } satisfies LaidOutPreviewStateMap;
                                    laidOutPreviewStateRef.current = next;
                                    return next;
                                  });
                                }}
                                onLoad={() =>
                                  setLaidOutPreviewState((prev) => {
                                    const next = {
                                      ...prev,
                                      [editingImage.id]: prev[editingImage.id]
                                        ? { ...prev[editingImage.id]!, status: 'ready' }
                                        : {
                                            status: 'ready',
                                            version: `${Date.now()}`,
                                          },
                                    } satisfies LaidOutPreviewStateMap;
                                    laidOutPreviewStateRef.current = next;
                                    return next;
                                  })
                                }
                              />
                              {(() => {
                                const status = laidOutPreviewState[editingImage.id]?.status ?? 'loading';
                                if (status === 'ready') return null;
                                return (
                                  <div className="absolute inset-0 flex items-center justify-center bg-white bg-opacity-80 text-gray-500 text-sm rounded">
                                    {status === 'loading' ? (
                                      <div className="text-center space-y-1">
                                        <div className="text-3xl">⏳</div>
                                        <div>Rendering preview…</div>
                                      </div>
                                    ) : (
                                      <div className="text-center space-y-1 text-gray-400">
                                        <div className="text-3xl">📐</div>
                                        <div>Preview not available</div>
                                      </div>
                                    )}
                                  </div>
                                );
                              })()}
                            </div>
                            <p className="text-[11px] text-gray-500 text-center md:text-left">
                              PNG refreshes after the Go renderer finishes.
                            </p>
                          </div>
                        </div>
                        <p className="text-xs text-gray-500 text-center md:text-left">
                          Client preview reflects computation instantly; server preview may lag while rendering.
                        </p>
                      </div>
                    ) : (
                      <div className="text-gray-400 text-center space-y-2">
                        <div className="text-4xl">📐</div>
                        <p className="text-sm">Loading...</p>
                      </div>
                    )}
                  </div>
                  
                  {/* Right: Override Controls */}
                  <div className="space-y-6">
                    <div>
                      <h4 className="text-sm font-semibold text-gray-700 uppercase tracking-wide mb-4">
                        Image-Specific Overrides
                      </h4>
                      <p className="text-sm text-gray-600 mb-4">
                        Fine-tune position and scale for this specific image without changing the template.
                      </p>
                    </div>

                    <SliderInput
                      label="User Scale"
                      value={editUserScale}
                      onChange={setEditUserScale}
                      min={0.5}
                      max={2}
                      step={0.05}
                      unit="×"
                    />
                    
                    <div className="grid grid-cols-2 gap-3">
                      <SliderInput
                        label="Position X"
                        value={editPositionX}
                        onChange={setEditPositionX}
                        min={-1}
                        max={1}
                        step={0.01}
                        unit="norm"
                      />
                      <SliderInput
                        label="Position Y"
                        value={editPositionY}
                        onChange={setEditPositionY}
                        min={-1}
                        max={1}
                        step={0.01}
                        unit="norm"
                      />
                    </div>

                    <div className="bg-blue-50 border border-blue-200 rounded-lg p-3">
                      <p className="text-xs text-blue-800">
                        <strong>Tip:</strong> These overrides only affect this laid-out image. 
                        The template settings remain unchanged for other images.
                      </p>
                    </div>
                    
                    <div className="flex justify-end space-x-3 pt-4">
                      <Button 
                        variant="secondary" 
                        onClick={() => {
                          setEditingLaidOutId(null);
                          // Reset to original values
                          if (editingImage) {
                            const overrides = (editingImage.overrides ?? {}) as Partial<ImageLayoutViewportSettings>;
                            setEditUserScale(overrides.user_scale ?? 1);
                            setEditPositionX(overrides.position_x ?? 0);
                            setEditPositionY(overrides.position_y ?? 0);
                          }
                        }}
                      >
                        Cancel
                      </Button>
                      <Button onClick={handleSaveEdit}>
                        Save Changes
                      </Button>
                    </div>
                  </div>
                </div>
              </CardBody>
            </Card>
          </div>
        );
      })()}
    </div>
  );
};
