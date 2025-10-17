import React, { useState, useMemo } from 'react';
import { load as loadYaml } from 'js-yaml';
import { Button, Card, CardBody, CardHeader } from '../../components/ui';
import {
  useGetZinesQuery,
  useGetZineQuery,
  useGetZinePagesQuery,
  useGetLaidOutPagesQuery,
  useGetPageTemplatesQuery,
  useGetPresetsQuery,
  useGetPresetYamlQuery,
  useLazyGetZinePreviewQuery,
  useCreateZineMutation,
  useUpdateZineMutation,
  useDeleteZineMutation,
  useSetZinePagesMutation,
  type Zine,
  type ZinePage,
  type LaidOutPage,
  type PageTemplate,
  type PresetInfo,
  type ZinePreviewSheet,
} from '../../api';

interface ZineTabProps {
  projectId: string;
}

interface PresetDetails {
  id: string;
  name: string;
  filename?: string;
  description?: string;
  ppi?: number;
  rows?: number;
  columns?: number;
  orientation?: string;
  margins?: {
    top?: string;
    bottom?: string;
    left?: string;
    right?: string;
  };
  marginSummary?: string;
  sheets?: number;
  slotsPerSheet?: number;
  totalSlots?: number;
  uniqueInputs?: number;
}

const FALLBACK_PRESETS: PresetInfo[] = [
  { id: '10_8_sheet_zine', name: '8-Page Fold', filename: '10_8_sheet_zine.yaml' },
  { id: '11_16_sheet_zine', name: '16-Page Fold', filename: '11_16_sheet_zine.yaml' },
];

const PRESET_DESCRIPTIONS: Record<string, string> = {
  '10_8_sheet_zine': 'Single-sheet 8-page booklet with four spreads per side.',
  '11_16_sheet_zine': 'Sixteen-page signature imposition tuned for half-letter folds.',
};

const coerceNumber = (value: unknown): number | undefined => {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return undefined;
};

const readTemplateNumber = (
  settings: Record<string, unknown> | undefined,
  keys: string[],
  fallback?: number
): number | undefined => {
  if (!settings) {
    return fallback;
  }
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(settings, key)) {
      const value = coerceNumber(settings[key]);
      if (value !== undefined) {
        return value;
      }
    }
  }
  return fallback;
};

const formatInchesValue = (value: number): string => {
  if (!Number.isFinite(value)) {
    return `${value}`;
  }
  if (Math.abs(value) >= 10) {
    return value.toFixed(1);
  }
  return value.toFixed(2);
};

const formatMarginValue = (value: unknown): string | undefined => {
  if (value === null || value === undefined) {
    return undefined;
  }
  if (typeof value === 'number') {
    return `${value} in`;
  }
  return String(value);
};

const parsePresetDetails = (
  preset: PresetInfo,
  yamlText: string | undefined,
  description?: string
): PresetDetails => {
  const details: PresetDetails = {
    id: preset.id,
    name: preset.name,
    filename: preset.filename,
    description: description ?? undefined,
  };
  if (!yamlText) {
    return details;
  }
  try {
    const parsed = loadYaml(yamlText) as Record<string, any> | undefined;
    if (!parsed || typeof parsed !== 'object') {
      return details;
    }
    const ppi = coerceNumber(parsed?.global?.ppi);
    if (ppi !== undefined) {
      details.ppi = ppi;
    }
    const rows = coerceNumber(parsed?.page_setup?.grid_size?.rows);
    if (rows !== undefined) {
      details.rows = rows;
    }
    const columns = coerceNumber(parsed?.page_setup?.grid_size?.columns);
    if (columns !== undefined) {
      details.columns = columns;
    }
    const orientation =
      typeof parsed?.page_setup?.orientation === 'string'
        ? parsed.page_setup.orientation
        : undefined;
    if (orientation) {
      details.orientation = orientation;
    }
    const marginSection = parsed?.page_setup?.margin;
    if (marginSection && typeof marginSection === 'object') {
      details.margins = {
        top: formatMarginValue((marginSection as any)?.top ?? (marginSection as any)?.Top),
        bottom: formatMarginValue(
          (marginSection as any)?.bottom ?? (marginSection as any)?.Bottom
        ),
        left: formatMarginValue((marginSection as any)?.left ?? (marginSection as any)?.Left),
        right: formatMarginValue((marginSection as any)?.right ?? (marginSection as any)?.Right),
      };
      const marginParts: string[] = [];
      if (details.margins.top) marginParts.push(`Top ${details.margins.top}`);
      if (details.margins.bottom) marginParts.push(`Bottom ${details.margins.bottom}`);
      if (details.margins.left) marginParts.push(`Left ${details.margins.left}`);
      if (details.margins.right) marginParts.push(`Right ${details.margins.right}`);
      if (marginParts.length > 0) {
        details.marginSummary = marginParts.join(', ');
      }
    }

    const outputPages = Array.isArray(parsed?.output_pages) ? parsed.output_pages : [];
    if (outputPages.length > 0) {
      details.sheets = outputPages.length;
      let maxSlots = 0;
      let totalSlots = 0;
      const uniqueInputs = new Set<number>();
      for (const outputPage of outputPages) {
        const layoutEntries = Array.isArray(outputPage?.layout) ? outputPage.layout : [];
        const count = layoutEntries.length;
        if (count > maxSlots) {
          maxSlots = count;
        }
        totalSlots += count;
        for (const entry of layoutEntries) {
          const idx = coerceNumber(entry?.input_index);
          if (idx !== undefined) {
            uniqueInputs.add(idx);
          }
        }
      }
      if (maxSlots > 0) {
        details.slotsPerSheet = maxSlots;
      }
      if (totalSlots > 0) {
        details.totalSlots = totalSlots;
      }
      if (uniqueInputs.size > 0) {
        details.uniqueInputs = uniqueInputs.size;
      }
    }
  } catch {
    // ignore parse errors; partial details already populated
  }
  return details;
};

export const ZineTab: React.FC<ZineTabProps> = ({ projectId }) => {
  // Fetch data
  const zinesQuery = useGetZinesQuery({ projectId });
  const laidOutPagesQuery = useGetLaidOutPagesQuery({ projectId });
  const pageTemplatesQuery = useGetPageTemplatesQuery({ projectId });
  const presetsQuery = useGetPresetsQuery();

  const [createZine] = useCreateZineMutation();
  const [updateZine] = useUpdateZineMutation();
  const [deleteZine] = useDeleteZineMutation();
  const [setZinePages] = useSetZinePagesMutation();

  // Memoize data
  const zines = useMemo(() => zinesQuery.data ?? [], [zinesQuery.data]);
  const laidOutPages = useMemo(() => laidOutPagesQuery.data ?? [], [laidOutPagesQuery.data]);
  const pageTemplates = useMemo(
    () => pageTemplatesQuery.data ?? [],
    [pageTemplatesQuery.data]
  );
  const rawPresetOptions = useMemo(
    () => presetsQuery.data ?? FALLBACK_PRESETS,
    [presetsQuery.data]
  );
  const presetOptions = useMemo(() => {
    if (!rawPresetOptions || rawPresetOptions.length === 0) {
      return FALLBACK_PRESETS;
    }
    return rawPresetOptions.map((preset) => {
      const fallback = FALLBACK_PRESETS.find((fp) => fp.id === preset.id);
      return {
        ...preset,
        name: fallback?.name ?? preset.name,
        filename: preset.filename ?? fallback?.filename ?? preset.filename,
      };
    });
  }, [rawPresetOptions]);
  const presetOptionMap = useMemo(() => {
    const map = new Map<string, PresetInfo>();
    for (const preset of presetOptions) {
      map.set(preset.id, preset);
    }
    return map;
  }, [presetOptions]);
  const pageTemplateMap = useMemo(() => {
    const map = new Map<string, PageTemplate>();
    for (const tpl of pageTemplates) {
      map.set(tpl.id, tpl);
    }
    return map;
  }, [pageTemplates]);
  const laidOutPageMap = useMemo(() => {
    const map = new Map<string, LaidOutPage>();
    for (const page of laidOutPages) {
      map.set(page.id, page);
    }
    return map;
  }, [laidOutPages]);

  // UI state
  const [selectedZineId, setSelectedZineId] = useState<string | null>(null);
  const [isCreatingZine, setIsCreatingZine] = useState(false);
  const [newZineName, setNewZineName] = useState('');
  const [newZineDescription, setNewZineDescription] = useState('');
  const [editingPages, setEditingPages] = useState(false);
  const [pageOrder, setPageOrder] = useState<string[]>([]);
  const [selectedPresetId, setSelectedPresetId] = useState<string>('');
  const [previewSheets, setPreviewSheets] = useState<ZinePreviewSheet[]>([]);
  const [previewStatus, setPreviewStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>(
    'idle'
  );
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewGeneratedAt, setPreviewGeneratedAt] = useState<string | null>(null);

  // Fetch selected zine details
  const selectedZineQuery = useGetZineQuery(
    { zineId: selectedZineId! },
    { skip: !selectedZineId }
  );
  const selectedZine = selectedZineQuery.data?.zine;
  const selectedZinePages = selectedZineQuery.data?.pages ?? [];
  const selectedPresetOption = selectedPresetId
    ? presetOptionMap.get(selectedPresetId)
    : undefined;
  const presetYamlQuery = useGetPresetYamlQuery(
    { presetId: selectedPresetId },
    { skip: !selectedPresetId }
  );
  const [triggerPreview] = useLazyGetZinePreviewQuery();
  const presetDetails = useMemo(() => {
    if (!selectedPresetOption) {
      return null;
    }
    const description = PRESET_DESCRIPTIONS[selectedPresetOption.id];
    if (!presetYamlQuery.data) {
      return parsePresetDetails(selectedPresetOption, undefined, description);
    }
    return parsePresetDetails(selectedPresetOption, presetYamlQuery.data, description);
  }, [selectedPresetOption, presetYamlQuery.data]);
  const presetInfoError = presetYamlQuery.isError;
  const exportPresetId = selectedPresetId || '10_8_sheet_zine';

  const pageSizeInfoMap = useMemo(() => {
    const info = new Map<string, { pixelLabel?: string; inchLabel?: string }>();
    for (const page of laidOutPages) {
      if (!page) continue;
      const meta = page.result;
      const widthPx = coerceNumber(meta?.width);
      const heightPx = coerceNumber(meta?.height);
      const template = pageTemplateMap.get(page.page_template_id);
      const templateSettings = template?.template as Record<string, unknown> | undefined;
      const dpi = readTemplateNumber(templateSettings, ['dpi', 'DPI'], 300);
      const pixelLabel =
        widthPx !== undefined && heightPx !== undefined
          ? `${Math.round(widthPx)} × ${Math.round(heightPx)} px`
          : undefined;
      let inchLabel: string | undefined;
      if (
        widthPx !== undefined &&
        heightPx !== undefined &&
        dpi !== undefined &&
        dpi > 0
      ) {
        const widthIn = widthPx / dpi;
        const heightIn = heightPx / dpi;
        inchLabel = `${formatInchesValue(widthIn)} × ${formatInchesValue(
          heightIn
        )} in @ ${Math.round(dpi)} DPI`;
      }
      info.set(page.id, {
        pixelLabel,
        inchLabel,
      });
    }
    return info;
  }, [laidOutPages, pageTemplateMap]);

  // Auto-select first zine
  React.useEffect(() => {
    if (zines.length > 0 && !selectedZineId) {
      setSelectedZineId(zines[0]!.id);
    }
  }, [zines, selectedZineId]);

  // Initialize page order when zine is selected
  React.useEffect(() => {
    if (selectedZinePages.length > 0) {
      const sortedPages = [...selectedZinePages].sort((a, b) => a.position - b.position);
      setPageOrder(sortedPages.map((p) => p.laid_out_page_id));
    } else {
      setPageOrder([]);
    }
  }, [selectedZinePages]);

  React.useEffect(() => {
    if (!presetOptions || presetOptions.length === 0) {
      setSelectedPresetId('');
      return;
    }
    setSelectedPresetId((prev) => {
      if (prev && presetOptions.some((preset) => preset.id === prev)) {
        return prev;
      }
      return presetOptions[0]!.id;
    });
  }, [presetOptions]);

  React.useEffect(() => {
    if (!selectedZine) {
      if (presetOptions.length > 0) {
        setSelectedPresetId((prev) =>
          prev && presetOptions.some((preset) => preset.id === prev)
            ? prev
            : presetOptions[0]!.id
        );
      }
      return;
    }
    const zinePresetId = (selectedZine as any)?.preset_id as string | undefined;
    if (zinePresetId && presetOptions.some((preset) => preset.id === zinePresetId)) {
      setSelectedPresetId(zinePresetId);
    }
  }, [selectedZine?.id, presetOptions, selectedZine]);

  React.useEffect(() => {
    setPreviewSheets([]);
    setPreviewStatus('idle');
    setPreviewError(null);
    setPreviewGeneratedAt(null);
  }, [selectedZineId, selectedPresetId, pageOrder.length]);

  const handleCreateZine = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const result = await createZine({
        projectId,
        name: newZineName,
        description: newZineDescription,
      }).unwrap();
      setSelectedZineId(result.zine.id);
      setIsCreatingZine(false);
      setNewZineName('');
      setNewZineDescription('');
    } catch (err) {
      alert('Failed to create zine: ' + (err as Error).message);
    }
  };

  const handleDeleteZine = async (zineId: string) => {
    if (!window.confirm('Delete this zine?')) return;
    try {
      await deleteZine({ zineId, projectId }).unwrap();
      if (selectedZineId === zineId) {
        setSelectedZineId(null);
      }
    } catch (err) {
      alert('Failed to delete zine: ' + (err as Error).message);
    }
  };

  const handlePreviewExport = async () => {
    if (!selectedZine) {
      return;
    }
    if (pageOrder.length === 0) {
      alert('Add pages to the zine before previewing');
      return;
    }
    setPreviewStatus('loading');
    setPreviewError(null);
    setPreviewSheets([]);
    setPreviewGeneratedAt(null);
    try {
      const data = await triggerPreview({
        zineId: selectedZine.id,
        presetId: exportPresetId,
      }).unwrap();
      setPreviewSheets(data.sheets ?? []);
      setPreviewStatus('ready');
      setPreviewGeneratedAt(data.generated_at ?? null);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : err && typeof err === 'object' && 'data' in err
          ? String((err as { data?: unknown }).data)
          : 'Failed to generate preview';
      setPreviewError(message);
      setPreviewStatus('error');
    }
  };

  const handleSavePageOrder = async () => {
    if (!selectedZineId) return;
    try {
      await setZinePages({ zineId: selectedZineId, laidOutPageIds: pageOrder }).unwrap();
      setEditingPages(false);
    } catch (err) {
      alert('Failed to save page order: ' + (err as Error).message);
    }
  };

  const handleAddPageToOrder = (pageId: string) => {
    if (!pageOrder.includes(pageId)) {
      setPageOrder([...pageOrder, pageId]);
    }
  };

  const handleRemovePageFromOrder = (index: number) => {
    setPageOrder(pageOrder.filter((_, i) => i !== index));
  };

  const handleMovePageUp = (index: number) => {
    if (index === 0) return;
    const newOrder = [...pageOrder];
    [newOrder[index - 1], newOrder[index]] = [newOrder[index]!, newOrder[index - 1]!];
    setPageOrder(newOrder);
  };

  const handleMovePageDown = (index: number) => {
    if (index === pageOrder.length - 1) return;
    const newOrder = [...pageOrder];
    [newOrder[index], newOrder[index + 1]] = [newOrder[index + 1]!, newOrder[index]!];
    setPageOrder(newOrder);
  };

  const getPagePreviewUrl = (pageId: string) => {
    return `/api/laid-out-pages/${encodeURIComponent(pageId)}/preview?variant=thumbnail`;
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">Zines</h2>
          <p className="text-sm text-gray-500 mt-1">
            Assemble pages into complete books and export for print
          </p>
        </div>
        <Button
          onClick={() => setIsCreatingZine(!isCreatingZine)}
          variant={isCreatingZine ? 'secondary' : 'primary'}
        >
          {isCreatingZine ? 'Cancel' : '+ Create Zine'}
        </Button>
      </div>

      {/* Create Zine Form */}
      {isCreatingZine && (
        <Card>
          <CardHeader>
            <h3 className="text-lg font-semibold text-gray-900">Create New Zine</h3>
          </CardHeader>
          <CardBody>
            <form onSubmit={handleCreateZine} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Zine Name
                </label>
                <input
                  type="text"
                  value={newZineName}
                  onChange={(e) => setNewZineName(e.target.value)}
                  className="w-full border border-gray-300 rounded-md px-3 py-2 focus:border-primary-500 focus:ring-1 focus:ring-primary-500"
                  placeholder="e.g., Summer Photobook"
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Description (optional)
                </label>
                <textarea
                  value={newZineDescription}
                  onChange={(e) => setNewZineDescription(e.target.value)}
                  className="w-full border border-gray-300 rounded-md px-3 py-2 focus:border-primary-500 focus:ring-1 focus:ring-primary-500"
                  placeholder="e.g., Main photobook with 24 pages"
                  rows={3}
                />
              </div>

              <div className="flex justify-end space-x-3">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setIsCreatingZine(false)}
                >
                  Cancel
                </Button>
                <Button type="submit">Create Zine</Button>
              </div>
            </form>
          </CardBody>
        </Card>
      )}

      {/* Zine Selector */}
      {!isCreatingZine && zines.length > 0 && (
        <Card>
          <CardHeader>
            <h3 className="text-sm font-semibold text-gray-700 uppercase tracking-wide">
              Your Zines
            </h3>
          </CardHeader>
          <CardBody>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {zines.map((zine) => (
                <button
                  key={zine.id}
                  type="button"
                  onClick={() => setSelectedZineId(zine.id)}
                  className={`text-left border-2 rounded-lg p-4 transition-all ${
                    selectedZineId === zine.id
                      ? 'border-primary-600 bg-primary-50 shadow-md'
                      : 'border-gray-300 hover:border-primary-400 bg-white'
                  }`}
                >
                  <div className="flex items-start justify-between mb-2">
                    <h4 className="font-semibold text-gray-900">{zine.name}</h4>
                    {selectedZineId === zine.id && (
                      <span className="text-primary-600 text-xl">●</span>
                    )}
                  </div>
                  {zine.description && (
                    <p className="text-sm text-gray-600 mb-2">{zine.description}</p>
                  )}
                  <p className="text-xs text-gray-500">
                    {new Date(zine.created_at).toLocaleDateString()}
                  </p>
                </button>
              ))}
            </div>
          </CardBody>
        </Card>
      )}

      {/* Selected Zine Content */}
      {selectedZine && (
        <div className="grid lg:grid-cols-2 gap-6">
          {/* Left: Page Order */}
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-lg font-semibold text-gray-900">Zine Pages</h3>
                  <p className="text-sm text-gray-500 mt-1">
                    {pageOrder.length} pages in this zine
                  </p>
                </div>
                <Button
                  variant={editingPages ? 'primary' : 'secondary'}
                  size="sm"
                  onClick={() => {
                    if (editingPages) {
                      handleSavePageOrder();
                    } else {
                      setEditingPages(true);
                    }
                  }}
                >
                  {editingPages ? 'Save Order' : 'Edit Pages'}
                </Button>
              </div>
            </CardHeader>
            <CardBody>
          <div className="space-y-2 max-h-[600px] overflow-y-auto">
            {pageOrder.map((pageId, index) => {
              const page = laidOutPageMap.get(pageId);
              const template = page ? pageTemplateMap.get(page.page_template_id) : undefined;
              const sizeInfo = pageSizeInfoMap.get(pageId);
              return (
                <div
                  key={`${pageId}-${index}`}
                  className="flex items-center space-x-3 p-3 border border-gray-200 rounded-lg bg-white"
                >
                      <div className="w-12 h-12 bg-gray-100 rounded flex items-center justify-center text-xs font-medium text-gray-600 flex-shrink-0">
                        {index + 1}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-gray-900 truncate">
                          {page?.id.substring(0, 12) ?? pageId.substring(0, 12)}...
                        </p>
                        <p className="text-xs text-gray-500 truncate">Page ID: {pageId}</p>
                        {template && (
                          <p className="text-xs text-gray-500 truncate">
                            Template: {template.name}
                          </p>
                        )}
                        {sizeInfo?.pixelLabel && (
                          <p className="text-xs text-gray-500">{sizeInfo.pixelLabel}</p>
                        )}
                        {sizeInfo?.inchLabel && (
                          <p className="text-xs text-gray-400">{sizeInfo.inchLabel}</p>
                        )}
                      </div>
                      {editingPages && (
                        <div className="flex flex-col space-y-1">
                          <button
                            type="button"
                            className="text-xs text-gray-600 hover:text-gray-800"
                            onClick={() => handleMovePageUp(index)}
                            disabled={index === 0}
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            className="text-xs text-gray-600 hover:text-gray-800"
                            onClick={() => handleMovePageDown(index)}
                            disabled={index === pageOrder.length - 1}
                          >
                            ↓
                          </button>
                          <button
                            type="button"
                            className="text-xs text-red-600 hover:text-red-800"
                            onClick={() => handleRemovePageFromOrder(index)}
                          >
                            ✕
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}

                {pageOrder.length === 0 && (
                  <div className="text-center py-8 text-gray-500">
                    <p className="text-sm">No pages in this zine yet.</p>
                    <p className="text-xs mt-2">
                      {editingPages ? 'Select pages from the right panel to add them.' : 'Click "Edit Pages" to add pages.'}
                    </p>
                  </div>
                )}
              </div>
            </CardBody>
          </Card>

          {/* Right: Available Pages or Export */}
          {editingPages ? (
            <Card>
              <CardHeader>
                <h3 className="text-lg font-semibold text-gray-900">Available Pages</h3>
                <p className="text-sm text-gray-500 mt-1">Click to add to zine</p>
              </CardHeader>
              <CardBody>
                <div className="space-y-2 max-h-[600px] overflow-y-auto">
                  {laidOutPages.map((page) => {
                    const template = pageTemplateMap.get(page.page_template_id);
                    const sizeInfo = pageSizeInfoMap.get(page.id);
                    return (
                      <button
                        key={page.id}
                        type="button"
                        onClick={() => handleAddPageToOrder(page.id)}
                        className="w-full flex items-center space-x-3 p-3 border border-gray-200 rounded-lg bg-white hover:border-primary-300 transition-colors"
                        disabled={pageOrder.includes(page.id)}
                      >
                        <div className="w-16 h-16 bg-gray-100 rounded flex-shrink-0">
                          {page.result ? (
                            <img
                              src={getPagePreviewUrl(page.id)}
                              alt="Page preview"
                              className="w-full h-full object-cover rounded"
                              onError={(e) => {
                                (e.target as HTMLImageElement).style.display = 'none';
                              }}
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-xs text-gray-400">
                              📄
                            </div>
                          )}
                        </div>
                        <div className="flex-1 text-left min-w-0">
                          <p className="text-sm font-medium text-gray-900 truncate">
                            {page.id.substring(0, 12)}...
                          </p>
                          {template && (
                            <p className="text-xs text-gray-500 truncate">Template: {template.name}</p>
                          )}
                          {sizeInfo?.pixelLabel && (
                            <p className="text-xs text-gray-500">{sizeInfo.pixelLabel}</p>
                          )}
                          {sizeInfo?.inchLabel && (
                            <p className="text-xs text-gray-400">{sizeInfo.inchLabel}</p>
                          )}
                        </div>
                        {pageOrder.includes(page.id) && (
                          <span className="text-xs text-green-600 font-medium">Added</span>
                        )}
                      </button>
                    );
                  })}

                  {laidOutPages.length === 0 && (
                    <div className="text-center py-8 text-gray-500">
                      <p className="text-sm">No pages available.</p>
                      <p className="text-xs mt-2">Create pages in the Page Layouts tab first.</p>
                    </div>
                  )}
                </div>
              </CardBody>
            </Card>
          ) : (
            <Card>
              <CardHeader>
                <h3 className="text-lg font-semibold text-gray-900">Export & Settings</h3>
              </CardHeader>
              <CardBody className="space-y-6">
                <div>
                  <h4 className="text-sm font-semibold text-gray-700 uppercase tracking-wide mb-3">
                    Zine Info
                  </h4>
                  <div className="space-y-2 text-sm">
                    <div>
                      <span className="text-gray-600">Name:</span>
                      <span className="ml-2 font-medium text-gray-900">{selectedZine.name}</span>
                    </div>
                    {selectedZine.description && (
                      <div>
                        <span className="text-gray-600">Description:</span>
                        <span className="ml-2 text-gray-900">{selectedZine.description}</span>
                      </div>
                    )}
                    <div>
                      <span className="text-gray-600">Pages:</span>
                      <span className="ml-2 font-medium text-gray-900">{pageOrder.length}</span>
                    </div>
                    <div>
                      <span className="text-gray-600">Created:</span>
                      <span className="ml-2 text-gray-900">
                        {new Date(selectedZine.created_at).toLocaleString()}
                      </span>
                    </div>
                    <div>
                      <span className="text-gray-600">Preset:</span>
                      <span className="ml-2 text-gray-900">
                        {selectedPresetOption?.name ?? exportPresetId}
                      </span>
                    </div>
                  </div>
                </div>

                <hr className="border-gray-200" />

                <div>
                  <h4 className="text-sm font-semibold text-gray-700 uppercase tracking-wide mb-3">
                    Export Options
                  </h4>
                  <p className="text-sm text-gray-600 mb-4">
                    Export this zine as a PDF ready for printing.
                  </p>

                  <div className="space-y-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        Imposition Preset
                      </label>
                      <select
                        value={selectedPresetId}
                        onChange={(e) => setSelectedPresetId(e.target.value)}
                        className="w-full border border-gray-300 rounded-md px-3 py-2 focus:border-primary-500 focus:ring-1 focus:ring-primary-500"
                      >
                        {presetOptions.map((preset) => (
                          <option key={preset.id} value={preset.id}>
                            {preset.name}
                          </option>
                        ))}
                      </select>
                      {selectedPresetOption?.filename && (
                        <p className="text-xs text-gray-500 mt-1">
                          File: {selectedPresetOption.filename}
                        </p>
                      )}
                    </div>

                    {presetInfoError ? (
                      <div className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-md p-2">
                        Failed to load preset details. Export will use {exportPresetId}.
                      </div>
                    ) : presetDetails ? (
                      <div className="text-xs text-gray-600 bg-gray-50 border border-gray-200 rounded-lg p-3 space-y-1">
                        {presetDetails.description && (
                          <p className="text-gray-500">{presetDetails.description}</p>
                        )}
                        <div className="grid grid-cols-2 gap-x-4 gap-y-1">
                          {presetDetails.ppi !== undefined && (
                            <>
                              <span className="text-gray-500">PPI</span>
                              <span className="text-gray-900 font-medium">
                                {Math.round(presetDetails.ppi)}
                              </span>
                            </>
                          )}
                          {presetDetails.rows !== undefined &&
                            presetDetails.columns !== undefined && (
                              <>
                                <span className="text-gray-500">Grid</span>
                                <span className="text-gray-900 font-medium">
                                  {presetDetails.rows} × {presetDetails.columns}
                                </span>
                              </>
                            )}
                          {presetDetails.slotsPerSheet !== undefined && (
                            <>
                              <span className="text-gray-500">Slots / Sheet</span>
                              <span className="text-gray-900 font-medium">
                                {presetDetails.slotsPerSheet}
                              </span>
                            </>
                          )}
                          {presetDetails.uniqueInputs !== undefined && (
                            <>
                              <span className="text-gray-500">Input Pages</span>
                              <span className="text-gray-900 font-medium">
                                {presetDetails.uniqueInputs}
                              </span>
                            </>
                          )}
                          {presetDetails.sheets !== undefined && (
                            <>
                              <span className="text-gray-500">Output Sheets</span>
                              <span className="text-gray-900 font-medium">
                                {presetDetails.sheets}
                              </span>
                            </>
                          )}
                          {presetDetails.orientation && (
                            <>
                              <span className="text-gray-500">Orientation</span>
                              <span className="text-gray-900 font-medium">
                                {presetDetails.orientation}
                              </span>
                            </>
                          )}
                        </div>
                        {presetDetails.marginSummary && (
                          <p className="text-gray-500">
                            Margins:{' '}
                            <span className="text-gray-900">{presetDetails.marginSummary}</span>
                          </p>
                        )}
                      </div>
                    ) : null}

                    <div className="space-y-2">
                      <Button
                        className="w-full"
                        onClick={() => {
                          if (pageOrder.length === 0) {
                            alert('Add pages to the zine before exporting');
                            return;
                          }
                          const url = `/api/zines/${encodeURIComponent(
                            selectedZine.id
                          )}/export?preset=${encodeURIComponent(exportPresetId)}`;
                          window.location.href = url;
                        }}
                        disabled={pageOrder.length === 0 || !selectedPresetId}
                      >
                        📥 Download Zine PDF
                      </Button>

                      <Button
                        variant="secondary"
                        className="w-full"
                        onClick={handlePreviewExport}
                        disabled={
                          pageOrder.length === 0 || !selectedPresetId || previewStatus === 'loading'
                        }
                      >
                        {previewStatus === 'loading' ? 'Generating Preview…' : '👁️ Preview Export'}
                      </Button>
                    </div>

                    {previewStatus === 'loading' && (
                      <p className="text-xs text-gray-500">Generating preview sheets…</p>
                    )}
                    {previewError && (
                      <div className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-md p-2">
                        {previewError}
                      </div>
                    )}
                    {previewStatus === 'ready' && previewSheets.length === 0 && !previewError && (
                      <p className="text-xs text-gray-500">
                        No preview sheets were produced for this preset.
                      </p>
                    )}
                    {previewStatus === 'ready' && previewSheets.length > 0 && (
                      <div className="space-y-3">
                        <div className="text-xs text-gray-500">
                          Preview generated{' '}
                          {previewGeneratedAt
                            ? new Date(previewGeneratedAt).toLocaleString()
                            : 'just now'}
                          .
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {previewSheets.map((sheet) => (
                            <div
                              key={`preview-${sheet.index}`}
                              className="border border-gray-200 rounded-lg bg-white shadow-sm overflow-hidden"
                            >
                              <div className="bg-gray-100 text-xs text-gray-600 px-3 py-2 flex items-center justify-between">
                                <span>Sheet {sheet.index + 1}</span>
                                <span>
                                  {sheet.width} × {sheet.height} px
                                </span>
                              </div>
                              <div className="bg-black/5 flex items-center justify-center">
                                <img
                                  src={sheet.image}
                                  alt={`Preview sheet ${sheet.index + 1}`}
                                  className="w-full h-full object-contain"
                                />
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <hr className="border-gray-200" />

                <div>
                  <h4 className="text-sm font-semibold text-gray-700 uppercase tracking-wide mb-3">
                    Manage Zine
                  </h4>
                  <Button
                    variant="danger"
                    size="sm"
                    className="w-full"
                    onClick={() => handleDeleteZine(selectedZine.id)}
                  >
                    Delete Zine
                  </Button>
                </div>
              </CardBody>
            </Card>
          )}
        </div>
      )}

      {/* Empty State */}
      {!isCreatingZine && zines.length === 0 && (
        <div className="text-center py-16 border-2 border-dashed border-gray-300 rounded-lg bg-gray-50">
          <div className="text-6xl mb-4">📚</div>
          <h4 className="text-lg font-semibold text-gray-900 mb-2">No zines yet</h4>
          <p className="text-sm text-gray-600 mb-4">
            Create your first zine to start assembling pages into a book
          </p>
          <Button onClick={() => setIsCreatingZine(true)}>+ Create Zine</Button>
        </div>
      )}

      {/* Loading & Error States */}
      {(zinesQuery.isLoading || laidOutPagesQuery.isLoading) && (
        <div className="text-center py-8 text-gray-500">
          <p>Loading...</p>
        </div>
      )}

      {(zinesQuery.isError || laidOutPagesQuery.isError) && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4">
          <p className="text-sm text-red-800">
            <strong>Error:</strong> Failed to load data. Please refresh the page.
          </p>
        </div>
      )}
    </div>
  );
};
