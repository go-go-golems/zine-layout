import React, { useState, useMemo } from 'react';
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
  type Asset,
} from '../../api';
import { Button, Card, CardBody, CardHeader, Input } from '../../components/ui';
import { SliderInput } from '../../components/SliderInput';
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

  const templates = useMemo(() => templatesQuery.data ?? [], [templatesQuery.data]);
  const assets = useMemo(() => assetsQuery.data ?? [], [assetsQuery.data]);
  const laidOutImages = useMemo(() => laidOutImagesQuery.data ?? [], [laidOutImagesQuery.data]);
  const sequences = useMemo(() => sequencesQuery.data ?? [], [sequencesQuery.data]);

  const previewAsset = useMemo(
    () => assets.find((a) => a.id === previewAssetId),
    [assets, previewAssetId]
  );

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

  const buildSettingsFromForm = (): Record<string, unknown> => {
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
    if (!window.confirm(`Delete template "${template.name}"?`)) return;
    await deleteTemplate({
      templateId: template.id,
      scopeKey: template.project_id ?? 'global',
    }).unwrap();
    if (editingTemplate?.id === template.id) {
      setEditingTemplate(null);
      resetForm();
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
  };

  const handleSaveEdit = async () => {
    if (!editingLaidOutId) return;
    await updateLaidOutImage({
      id: editingLaidOutId,
      overrides: {
        user_scale: editUserScale,
        position_x: editPositionX,
        position_y: editPositionY,
      },
    }).unwrap();
    setEditingLaidOutId(null);
  };

  // Helper to get preview URL for laid-out images
  const getLaidOutImagePreviewUrl = (imageId: string, variant: 'thumbnail' | 'full' | 'combined' = 'thumbnail') => {
    const params = new URLSearchParams();
    if (variant) {
      params.set('variant', variant);
    }
    const query = params.toString();
    const suffix = query ? `?${query}` : '';
    return `/api/laid-out-images/${encodeURIComponent(imageId)}/preview${suffix}`;
  };

  // Create/update preview laid-out image when asset is selected
  const handleUpdatePreview = async () => {
    if (!previewAssetId) {
      setPreviewLaidOutImageId(null);
      return;
    }

    // Find if we already have a preview laid-out image for this asset
    const existingPreview = laidOutImages.find(
      (img) => img.asset_id === previewAssetId && img.id === previewLaidOutImageId
    );

    const settings = buildSettingsFromForm();

    try {
      if (existingPreview) {
        // Update existing preview with new settings as overrides
        await updateLaidOutImage({
          id: existingPreview.id,
          overrides: settings as Partial<ImageLayoutViewportSettings>,
        }).unwrap();
      } else {
        // Create new preview laid-out image
        // First, we need a template to work with
        // If editing existing template, use that; otherwise use first available or create temp
        let templateId = editingTemplate?.id;
        
        if (!templateId && templates.length > 0) {
          templateId = templates[0]!.id;
        }

        if (templateId) {
          const result = await createLaidOutImage({
            projectId,
            assetId: previewAssetId,
            templateId: templateId,
            overrides: settings as Partial<ImageLayoutViewportSettings>,
          }).unwrap();
          setPreviewLaidOutImageId(result.id);
        }
      }
    } catch (err) {
      console.error('Failed to create/update preview:', err);
    }
  };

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
                        <Button
                          type="button"
                          size="sm"
                          className="w-full mt-2"
                          onClick={handleUpdatePreview}
                        >
                          🔄 Update Preview
                        </Button>
                      )}
                    </div>

                    {/* Preview Panel */}
                    <div className="border-2 border-gray-300 rounded-lg p-6 bg-gray-50 min-h-[500px] flex flex-col items-center justify-center">
                      {previewAssetId && previewLaidOutImageId ? (
                        <div className="w-full">
                          <div className="bg-white border-2 border-gray-400 shadow-lg mb-4 flex items-center justify-center p-4">
                            <img
                              key={previewLaidOutImageId}
                              src={getLaidOutImagePreviewUrl(previewLaidOutImageId, 'full')}
                              alt="Backend-rendered preview"
                              className="max-w-full max-h-96 object-contain"
                              onError={(e) => {
                                const target = e.target as HTMLImageElement;
                                target.style.display = 'none';
                                target.parentElement!.innerHTML = '<div class="text-gray-400 text-center p-8"><div class="text-4xl mb-2">⏳</div><div class="text-sm">Rendering preview...</div><div class="text-xs mt-2">This may take a moment</div></div>';
                              }}
                            />
                          </div>
                          <div className="text-sm text-gray-600 space-y-2">
                            <div className="flex justify-between">
                              <span>Paper:</span>
                              <span className="font-medium">
                                {paperWidth}" × {paperHeight}" @ {dpi} DPI
                              </span>
                            </div>
                            <div className="flex justify-between">
                              <span>Canvas:</span>
                              <span className="font-medium">
                                {Math.round((orientation === 'portrait' ? paperWidth : paperHeight) * dpi)} ×{' '}
                                {Math.round((orientation === 'portrait' ? paperHeight : paperWidth) * dpi)} px
                              </span>
                            </div>
                            <div className="flex justify-between">
                              <span>Mode:</span>
                              <span className="font-medium capitalize">{cropMode}</span>
                            </div>
                          </div>
                          <div className="mt-4 p-3 bg-green-50 border border-green-200 rounded text-xs text-green-800">
                            <strong>✓ Backend-Rendered:</strong> This preview shows the exact
                            output computed by the server using your template settings.
                          </div>
                        </div>
                      ) : (
                        <div className="text-center text-gray-400">
                          <div className="text-6xl mb-4">📐</div>
                          <p className="text-sm mb-2">
                            {previewAssetId
                              ? 'Click "Update Preview" to see the backend-rendered result'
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
              className="grid md:grid-cols-3 gap-4"
            >
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Asset</label>
                <select
                  value={createAssetId}
                  onChange={(e) => setCreateAssetId(e.target.value)}
                  className="w-full border border-gray-300 rounded-md px-3 py-2 focus:border-primary-500 focus:ring-1 focus:ring-primary-500"
                  required
                >
                  <option value="">Select asset...</option>
                  {assets.map((asset) => (
                    <option key={asset.id} value={asset.id}>
                      {asset.filename}
                    </option>
                  ))}
                </select>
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

              <div className="flex items-end">
                <Button type="submit" className="w-full">
                  Create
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
            const template = templates.find((t) => t.id === image.template_id);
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
                    {/* Backend-Rendered Preview */}
                    <div className="aspect-[4/3] bg-gray-100 rounded overflow-hidden flex items-center justify-center border border-gray-200">
                      <img
                        src={getLaidOutImagePreviewUrl(image.id)}
                        alt={asset?.filename ?? 'Laid out image'}
                        className="w-full h-full object-cover"
                        onError={(e) => {
                          // Fallback to raw asset if preview not available
                          const target = e.target as HTMLImageElement;
                          if (asset) {
                            target.src = asset.url ?? `/projects/${projectId}/images/${asset.filename}`;
                            target.className = 'max-w-full max-h-full object-contain';
                          } else {
                            target.style.display = 'none';
                            target.parentElement!.innerHTML = '<div class="text-gray-400 text-center"><div class="text-2xl mb-2">📐</div><div class="text-xs">Preview rendering...</div></div>';
                          }
                        }}
                      />
                    </div>

                    <div>
                      <p className="text-sm font-semibold text-gray-900 truncate">
                        {asset?.filename ?? image.asset_id}
                      </p>
                      <p className="text-xs text-gray-500 truncate">
                        Template: {template?.name ?? image.template_id}
                      </p>
                    </div>

                    <div className="flex space-x-2">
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
                  {/* Left: Backend-Rendered Preview */}
                  <div className="bg-gray-50 p-6 rounded-lg flex items-center justify-center min-h-[400px]">
                    {editingImage ? (
                      <div className="text-center w-full">
                        <div className="bg-white border-2 border-gray-400 shadow-lg mb-4 inline-block max-w-full">
                          <img
                            key={`${editingImage.id}-${editUserScale}-${editPositionX}-${editPositionY}`}
                            src={getLaidOutImagePreviewUrl(editingImage.id, 'full')}
                            alt="Preview with overrides"
                            className="max-w-sm max-h-80 object-contain"
                            onError={(e) => {
                              const target = e.target as HTMLImageElement;
                              target.style.display = 'none';
                              target.parentElement!.innerHTML = '<div class="text-gray-400 text-center p-8"><div class="text-4xl mb-2">⏳</div><div class="text-sm">Rendering preview...</div><div class="text-xs mt-2">Save changes to see updated preview</div></div>';
                            }}
                          />
                        </div>
                        <p className="text-xs text-gray-500">
                          Backend-rendered preview • Scale: {editUserScale.toFixed(2)}×
                        </p>
                        <p className="text-xs text-gray-400 mt-1">
                          Save changes to see updated preview
                        </p>
                      </div>
                    ) : (
                      <div className="text-gray-400">
                        <div className="text-4xl mb-2">📐</div>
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
