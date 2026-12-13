import React, { useState, useMemo, useCallback } from 'react';
import { Button, Card, CardBody, CardHeader, Input } from '../../components/ui';
import { SliderInput } from '../../components/SliderInput';
import { AnchorGrid } from '../../components/AnchorGrid';
import {
  useGetAssetsQuery,
  useGetPageTemplatesQuery,
  useGetLaidOutPagesQuery,
  useGetLaidOutImagesQuery,
  useGetImageLayoutTemplatesQuery,
  useCreatePageTemplateMutation,
  useCreateGlobalPageTemplateMutation,
  useUpdatePageTemplateMutation,
  useDeletePageTemplateMutation,
  useComputePageLayoutMutation,
  useCreateLaidOutPageMutation,
  useUpdateLaidOutPageMutation,
  useDeleteLaidOutPageMutation,
  type PageTemplate,
  type LaidOutPage,
  type LaidOutImage,
  type ImageLayoutTemplate,
  type Asset,
} from '../../api';
import { PageLayoutPreview, type PageLayoutResolvedSettings } from '../../components/PageLayoutPreview';
import { PageSpreadSplitPreview } from '../../components/PageSpreadSplitPreview';

interface PageLayoutsTabProps {
  projectId: string;
}

type PagePreviewEntry = {
  status: 'loading' | 'ready' | 'error';
  updatedAt?: string;
  version: string;
};

type PagePreviewState = Record<string, PagePreviewEntry>;

type TemplatePreviewComputation = Awaited<ReturnType<ReturnType<ReturnType<typeof useComputePageLayoutMutation>[0]>['unwrap']>>;

export const PageLayoutsTab: React.FC<PageLayoutsTabProps> = ({ projectId }) => {
  // Fetch data
  const pageTemplatesQuery = useGetPageTemplatesQuery({ projectId });
  const laidOutPagesQuery = useGetLaidOutPagesQuery({ projectId });
  const laidOutImagesQuery = useGetLaidOutImagesQuery({ projectId });
  const imageLayoutTemplatesQuery = useGetImageLayoutTemplatesQuery({ projectId });
  const assetsQuery = useGetAssetsQuery({ projectId });

  const [createPageTemplate] = useCreatePageTemplateMutation();
  const [createGlobalPageTemplate] = useCreateGlobalPageTemplateMutation();
  const [updatePageTemplate] = useUpdatePageTemplateMutation();
  const [deletePageTemplate] = useDeletePageTemplateMutation();
  const [computePageLayout] = useComputePageLayoutMutation();
  const [createLaidOutPage] = useCreateLaidOutPageMutation();
  const [updateLaidOutPage] = useUpdateLaidOutPageMutation();
  const [deleteLaidOutPage] = useDeleteLaidOutPageMutation();

  // Memoize data
  const pageTemplates = useMemo(() => pageTemplatesQuery.data ?? [], [pageTemplatesQuery.data]);
  const laidOutPages = useMemo(() => laidOutPagesQuery.data ?? [], [laidOutPagesQuery.data]);
  const laidOutImages = useMemo(() => laidOutImagesQuery.data ?? [], [laidOutImagesQuery.data]);
  const imageLayoutTemplates = useMemo(
    () => imageLayoutTemplatesQuery.data ?? [],
    [imageLayoutTemplatesQuery.data]
  );
  const assets = useMemo(() => assetsQuery.data ?? [], [assetsQuery.data]);

  const pageTemplateMap = useMemo(() => {
    const map = new Map<string, PageTemplate>();
    for (const tpl of pageTemplates) {
      map.set(tpl.id, tpl);
    }
    return map;
  }, [pageTemplates]);

  const laidOutImageMap = useMemo(() => {
    const map = new Map<string, LaidOutImage>();
    for (const image of laidOutImages) {
      map.set(image.id, image);
    }
    return map;
  }, [laidOutImages]);

  const imageLayoutTemplateMap = useMemo(() => {
    const map = new Map<string, ImageLayoutTemplate>();
    for (const tpl of imageLayoutTemplates) {
      map.set(tpl.id, tpl);
    }
    return map;
  }, [imageLayoutTemplates]);

  const assetMap = useMemo(() => {
    const map = new Map<string, Asset>();
    for (const asset of assets) {
      map.set(asset.id, asset);
    }
    return map;
  }, [assets]);

  const coerceNumber = (value: unknown): number | undefined => {
    if (typeof value === 'number' && !Number.isNaN(value)) {
      return value;
    }
    if (typeof value === 'string') {
      const parsed = Number(value);
      if (!Number.isNaN(parsed)) {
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

  const readTemplateBoolean = (
    settings: Record<string, unknown> | undefined,
    keys: string[],
    fallback = false
  ): boolean => {
    if (!settings) return fallback;
    for (const key of keys) {
      if (Object.prototype.hasOwnProperty.call(settings, key)) {
        const value = settings[key];
        if (typeof value === 'boolean') return value;
        if (typeof value === 'string') {
          const lower = value.trim().toLowerCase();
          if (lower === 'true') return true;
          if (lower === 'false') return false;
        }
        if (typeof value === 'number') {
          if (!Number.isNaN(value)) {
            return value !== 0;
          }
        }
      }
    }
    return fallback;
  };

  const readTemplateString = (
    settings: Record<string, unknown> | undefined,
    keys: string[],
    fallback?: string | null
  ): string | null | undefined => {
    if (!settings) return fallback;
    for (const key of keys) {
      if (Object.prototype.hasOwnProperty.call(settings, key)) {
        const value = settings[key];
        if (typeof value === 'string') return value;
      }
    }
    return fallback;
  };

  const computeViewportPx = (template?: PageTemplate) => {
    if (!template) {
      return undefined;
    }
    const settings = template.template as Record<string, unknown> | undefined;
    const widthIn = readTemplateNumber(
      settings,
      ['pageWidthIn', 'page_width_in', 'PageWidthIn'],
      pageWidth
    );
    const heightIn = readTemplateNumber(
      settings,
      ['pageHeightIn', 'page_height_in', 'PageHeightIn'],
      pageHeight
    );
    const templateDpi = readTemplateNumber(settings, ['dpi', 'DPI'], dpi) ?? dpi;
    const marginTopIn =
      readTemplateNumber(settings, ['marginTopIn', 'margin_top_in', 'MarginTopIn'], 0) ?? 0;
    const marginBottomIn =
      readTemplateNumber(settings, ['marginBottomIn', 'margin_bottom_in', 'MarginBottomIn'], 0) ??
      0;
    const marginLeftIn =
      readTemplateNumber(settings, ['marginLeftIn', 'margin_left_in', 'MarginLeftIn'], 0) ?? 0;
    const marginRightIn =
      readTemplateNumber(settings, ['marginRightIn', 'margin_right_in', 'MarginRightIn'], 0) ?? 0;

    if (widthIn === undefined || heightIn === undefined || templateDpi === undefined) {
      return undefined;
    }

    const contentWidthIn = Math.max(0, widthIn - (marginLeftIn + marginRightIn));
    const contentHeightIn = Math.max(0, heightIn - (marginTopIn + marginBottomIn));
    return {
      widthPx: Math.round(contentWidthIn * templateDpi),
      heightPx: Math.round(contentHeightIn * templateDpi),
    };
  };

  const formatViewportSize = (template?: PageTemplate) => {
    const viewport = computeViewportPx(template);
    if (!viewport) {
      return '—';
    }
    return `${viewport.widthPx} × ${viewport.heightPx} px`;
  };

  const formatRectSize = (rect?: { w?: number; h?: number } | null) => {
    if (!rect || rect.w === undefined || rect.h === undefined) {
      return '—';
    }
    return `${Math.round(rect.w)} × ${Math.round(rect.h)} px`;
  };

  const getLaidOutImagePreviewUrl = useCallback((image: LaidOutImage, variant = 'thumbnail') => {
    const params = new URLSearchParams();
    if (variant) {
      params.set('variant', variant);
    }
    const updatedAt = image.updated_at ?? image.created_at;
    if (updatedAt) {
      const parsed = Date.parse(updatedAt);
      if (!Number.isNaN(parsed)) {
        params.set('v', `${parsed}`);
      }
    }
    const query = params.toString();
    const suffix = query ? `?${query}` : '';
    return `/api/laid-out-images/${encodeURIComponent(image.id)}/preview${suffix}`;
  }, []);

  // UI state
  const [isCreatingTemplate, setIsCreatingTemplate] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<PageTemplate | null>(null);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('');
  const [selectedPageId, setSelectedPageId] = useState<string | null>(null);
  const [selectedLaidOutImageId, setSelectedLaidOutImageId] = useState<string>('');
  const [pagePreviewState, setPagePreviewState] = useState<PagePreviewState>({});
  const [pagePreviewMode, setPagePreviewMode] = useState<'client' | 'server'>('client');
  // Template preview state
  const [templatePreviewImageId, setTemplatePreviewImageId] = useState<string>('');
  const [templatePreviewComputation, setTemplatePreviewComputation] = useState<TemplatePreviewComputation | null>(null);
  const [isComputingPreview, setIsComputingPreview] = useState(false);
  const [templatePreviewFullCanvas, setTemplatePreviewFullCanvas] = useState<HTMLCanvasElement | null>(null);
  // Template form state
  const [templateName, setTemplateName] = useState('');
  const [templateDescription, setTemplateDescription] = useState('');
  const [isGlobalTemplate, setIsGlobalTemplate] = useState(false);
  const [pageWidth, setPageWidth] = useState(8.5);
  const [pageHeight, setPageHeight] = useState(11);
  const [dpi, setDpi] = useState(300);
  const [uniformMargins, setUniformMargins] = useState(true);
  const [marginAll, setMarginAll] = useState(0.5);
  const [marginTop, setMarginTop] = useState(0.5);
  const [marginRight, setMarginRight] = useState(0.5);
  const [marginBottom, setMarginBottom] = useState(0.5);
  const [marginLeft, setMarginLeft] = useState(0.5);
  const [positioningMode, setPositioningMode] = useState<'fill' | 'snap' | 'absolute'>('fill');
  const [anchorPreset, setAnchorPreset] = useState('center');
  const [isSpread, setIsSpread] = useState(false);
  const [gutterWidth, setGutterWidth] = useState(0.25);
  const [gutterOverlap, setGutterOverlap] = useState(0);
  const [borderEnabled, setBorderEnabled] = useState(false);
  const [borderColor, setBorderColor] = useState('#000000');
  const [borderType, setBorderType] = useState<'plain' | 'dotted' | 'dashed' | 'corner'>('plain');
  const [imageX, setImageX] = useState(0);
  const [imageY, setImageY] = useState(0);
  const [imageWidth, setImageWidth] = useState(4);
  const [imageHeight, setImageHeight] = useState(6);

  const selectedTemplate = useMemo(
    () => pageTemplates.find((t) => t.id === selectedTemplateId),
    [pageTemplates, selectedTemplateId]
  );
  const selectedPage = useMemo(
    () => laidOutPages.find((p) => p.id === selectedPageId),
    [laidOutPages, selectedPageId]
  );

  // Auto-select first template if none selected
  React.useEffect(() => {
    if (pageTemplates.length > 0 && !selectedTemplateId) {
      setSelectedTemplateId(pageTemplates[0]!.id);
    }
  }, [pageTemplates, selectedTemplateId]);

  // Don't auto-select image - let user choose or keep it as "None"
  // This allows previewing just the page structure

  // Build preview settings from current form values
  const buildPreviewSettings = useCallback(() => {
    return {
      pageWidthIn: pageWidth,
      pageHeightIn: pageHeight,
      dpi,
      marginTopIn: uniformMargins ? marginAll : marginTop,
      marginRightIn: uniformMargins ? marginAll : marginRight,
      marginBottomIn: uniformMargins ? marginAll : marginBottom,
      marginLeftIn: uniformMargins ? marginAll : marginLeft,
      positioningMode,
      isSpread,
      gutterWidthIn: isSpread ? gutterWidth : 0,
      gutterOverlapIn: isSpread ? gutterOverlap : 0,
      imageXIn: positioningMode === 'absolute' ? imageX : undefined,
      imageYIn: positioningMode === 'absolute' ? imageY : undefined,
      imageWidthIn: positioningMode === 'absolute' ? imageWidth : undefined,
      imageHeightIn: positioningMode === 'absolute' ? imageHeight : undefined,
      borderEnabled,
      borderColor,
      borderType,
    };
  }, [
    pageWidth,
    pageHeight,
    dpi,
    uniformMargins,
    marginAll,
    marginTop,
    marginRight,
    marginBottom,
    marginLeft,
    positioningMode,
    isSpread,
    gutterWidth,
    gutterOverlap,
    imageX,
    imageY,
    imageWidth,
    imageHeight,
    borderEnabled,
    borderColor,
    borderType,
  ]);

  const templatePreviewSettings = useMemo<PageLayoutResolvedSettings | null>(() => {
    if (!isCreatingTemplate && !editingTemplate) {
      return null;
    }
    return buildPreviewSettings();
  }, [isCreatingTemplate, editingTemplate, buildPreviewSettings]);

  // Compute preview geometry on server when settings change
  React.useEffect(() => {
    if (!isCreatingTemplate && !editingTemplate) {
      setTemplatePreviewComputation(null);
      setIsComputingPreview(false);
      return;
    }

    let cancelled = false;
    const settings = buildPreviewSettings();
    
    console.log('[PageTemplate Preview] Settings changed, requesting server computation');
    console.log('  Settings:', settings);
    console.log('  LaidOutImageId:', templatePreviewImageId || '(none)');

    const timeout = setTimeout(async () => {
      if (cancelled) return;
      setIsComputingPreview(true);
      try {
        const result = await computePageLayout({
          settings,
          laidOutImageId: templatePreviewImageId || undefined,
        }).unwrap();
        if (cancelled) return;
        
        console.log('[PageTemplate Preview] Server computation complete');
        console.log('  Page:', result.page);
        console.log('  ContentRect:', result.content_rect);
        console.log('  Margins:', result.margins);
        console.log('  LayoutResult:', result.layout_result);
        
        setTemplatePreviewComputation(result);
        setIsComputingPreview(false);
      } catch (err) {
        if (cancelled) return;
        console.error('[PageTemplate Preview] Server computation failed:', err);
        setTemplatePreviewComputation(null);
        setIsComputingPreview(false);
      }
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, [
    isCreatingTemplate,
    editingTemplate,
    templatePreviewImageId,
    buildPreviewSettings,
    computePageLayout,
  ]);

  React.useEffect(() => {
    setPagePreviewState((prev) => {
      const next: Record<
        string,
        { status: 'loading' | 'ready' | 'error'; updatedAt?: string; version: string }
      > = {};
      let changed = false;
      const seen = new Set<string>();

      const computeVersion = (updatedAt: string | undefined) => {
        if (!updatedAt) {
          return `${Date.now()}`;
        }
        const parsed = Date.parse(updatedAt);
        return Number.isNaN(parsed) ? `${Date.now()}` : `${parsed}`;
      };

      for (const page of laidOutPages) {
        seen.add(page.id);
        const updatedAt = page.updated_at ?? page.created_at ?? '';
        const prevEntry = prev[page.id];
        if (!prevEntry) {
          changed = true;
          next[page.id] = {
            status: 'loading',
            updatedAt,
            version: computeVersion(updatedAt),
          };
          continue;
        }
        if (prevEntry.updatedAt !== updatedAt) {
          changed = true;
          next[page.id] = {
            status: 'loading',
            updatedAt,
            version: computeVersion(updatedAt),
          };
          continue;
        }
        next[page.id] = prevEntry;
      }

      for (const id of Object.keys(prev)) {
        if (!seen.has(id)) {
          changed = true;
        }
      }

      if (!changed) {
        return prev;
      }
      return next;
    });
  }, [laidOutPages]);

  React.useEffect(() => {
    setPagePreviewState((prev) => {
      const next: PagePreviewState = { ...prev };
      const seen = new Set<string>();
      for (const page of laidOutPages) {
        seen.add(page.id);
        const updatedAt = page.updated_at ?? page.created_at ?? '';
        const prevEntry = prev[page.id];
        if (!prevEntry || prevEntry.updatedAt !== updatedAt) {
          next[page.id] = {
            status: 'loading',
            updatedAt,
            version: prevEntry?.version ?? `${Date.now()}`,
          };
        }
      }
      for (const id of Object.keys(next)) {
        if (!seen.has(id)) {
          delete next[id];
        }
      }
      return next;
    });
  }, [laidOutPages]);

  const resetTemplateForm = () => {
    setTemplateName('');
    setTemplateDescription('');
    setIsGlobalTemplate(false);
    setPageWidth(8.5);
    setPageHeight(11);
    setDpi(300);
    setUniformMargins(true);
    setMarginAll(0.5);
    setMarginTop(0.5);
    setMarginRight(0.5);
    setMarginBottom(0.5);
    setMarginLeft(0.5);
    setPositioningMode('fill');
    setAnchorPreset('center');
    setIsSpread(false);
    setGutterWidth(0.25);
    setGutterOverlap(0);
    setBorderEnabled(false);
    setBorderColor('#000000');
    setBorderType('plain');
    setImageX(0);
    setImageY(0);
    setImageWidth(4);
    setImageHeight(6);
    setTemplatePreviewImageId('');
  };

  const loadTemplateIntoForm = (template: PageTemplate) => {
    setEditingTemplate(template);
    setTemplateName(template.name);
    setTemplateDescription(template.description ?? '');
    setIsGlobalTemplate(template.scope === 'global');

    const settings = template.template as Record<string, any>;
    setPageWidth(settings?.pageWidthIn ?? settings?.page_width_in ?? settings?.PageWidthIn ?? 8.5);
    setPageHeight(settings?.pageHeightIn ?? settings?.page_height_in ?? settings?.PageHeightIn ?? 11);
    setDpi(settings?.dpi ?? settings?.DPI ?? 300);
    setMarginTop(settings?.marginTopIn ?? settings?.margin_top_in ?? settings?.MarginTopIn ?? 0.5);
    setMarginRight(settings?.marginRightIn ?? settings?.margin_right_in ?? settings?.MarginRightIn ?? 0.5);
    setMarginBottom(settings?.marginBottomIn ?? settings?.margin_bottom_in ?? settings?.MarginBottomIn ?? 0.5);
    setMarginLeft(settings?.marginLeftIn ?? settings?.margin_left_in ?? settings?.MarginLeftIn ?? 0.5);
    setPositioningMode(settings?.positioningMode ?? 'fill');
    setAnchorPreset(settings?.anchorPreset ?? 'center');
    setIsSpread(settings?.isSpread ?? false);
    setGutterWidth(settings?.gutterWidthIn ?? 0.25);
    setGutterOverlap(settings?.gutterOverlapIn ?? 0);
    setBorderEnabled(settings?.borderEnabled ?? false);
    setBorderColor(settings?.borderColor ?? '#000000');
    setBorderType(settings?.borderType ?? 'plain');
    
    if (settings?.positioningMode === 'absolute') {
      setImageX(settings?.imageXIn ?? 0);
      setImageY(settings?.imageYIn ?? 0);
      setImageWidth(settings?.imageWidthIn ?? 4);
      setImageHeight(settings?.imageHeightIn ?? 6);
    }

    // Check if margins are uniform
    const marginTopVal = settings?.marginTopIn ?? settings?.margin_top_in ?? settings?.MarginTopIn ?? 0.5;
    const marginRightVal = settings?.marginRightIn ?? settings?.margin_right_in ?? settings?.MarginRightIn ?? 0.5;
    const marginBottomVal = settings?.marginBottomIn ?? settings?.margin_bottom_in ?? settings?.MarginBottomIn ?? 0.5;
    const marginLeftVal = settings?.marginLeftIn ?? settings?.margin_left_in ?? settings?.MarginLeftIn ?? 0.5;
    const allEqual =
      marginTopVal === marginRightVal &&
      marginTopVal === marginBottomVal &&
      marginTopVal === marginLeftVal;
    setUniformMargins(allEqual);
    if (allEqual) setMarginAll(marginTopVal);
  };

  const buildTemplatePayload = () => {
    const margins = {
      top: uniformMargins ? marginAll : marginTop,
      right: uniformMargins ? marginAll : marginRight,
      bottom: uniformMargins ? marginAll : marginBottom,
      left: uniformMargins ? marginAll : marginLeft,
    };
    const payload: Record<string, unknown> = {
      pageWidthIn: pageWidth,
      pageHeightIn: pageHeight,
      dpi,
      marginTopIn: margins.top,
      marginRightIn: margins.right,
      marginBottomIn: margins.bottom,
      marginLeftIn: margins.left,
      positioningMode,
      anchorPreset,
      isSpread,
      gutterWidthIn: isSpread ? gutterWidth : 0,
      gutterOverlapIn: isSpread ? gutterOverlap : 0,
      borderEnabled,
      borderColor,
      borderType,
    };
    if (positioningMode === 'absolute') {
      payload.imageXIn = imageX;
      payload.imageYIn = imageY;
      payload.imageWidthIn = imageWidth;
      payload.imageHeightIn = imageHeight;
    }
    return payload;
  };

  const handleCreateTemplate = async (event: React.FormEvent) => {
    event.preventDefault();
    const templatePayload = buildTemplatePayload();
    try {
      const created = await (isGlobalTemplate
        ? createGlobalPageTemplate({
            name: templateName || 'Untitled Page Template',
            description: templateDescription || undefined,
            template: templatePayload,
          }).unwrap()
        : createPageTemplate({
            projectId,
            name: templateName || 'Untitled Page Template',
            description: templateDescription || undefined,
            template: templatePayload,
          }).unwrap());
      setIsCreatingTemplate(false);
      resetTemplateForm();
      if (created?.id) {
        setSelectedTemplateId(created.id);
      }
    } catch (err) {
      console.error('Failed to create page template', err);
      alert('Failed to create page template. Check the fields and try again.');
    }
  };

  const handleUpdateTemplate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!editingTemplate) return;

    const templatePayload = buildTemplatePayload();
    try {
      await updatePageTemplate({
        templateId: editingTemplate.id,
        name: templateName || undefined,
        description: templateDescription || undefined,
        template: templatePayload,
      }).unwrap();
      setEditingTemplate(null);
      resetTemplateForm();
    } catch (err) {
      console.error('Failed to update page template', err);
      alert('Failed to update page template. Check the fields and try again.');
    }
  };

  const handleDeleteTemplate = async (template: PageTemplate) => {
    const dependentPages = laidOutPages.filter((page) => page.page_template_id === template.id);
    const confirmMessage =
      dependentPages.length > 0
        ? `Template "${template.name}" is used by ${dependentPages.length} page(s). Deleting it will also remove those pages. Continue?`
        : `Delete template "${template.name}"?`;
    if (!window.confirm(confirmMessage)) return;

    try {
      for (const page of dependentPages) {
        await deleteLaidOutPage({ pageId: page.id, projectId }).unwrap();
      }
      await deletePageTemplate({
        templateId: template.id,
        scopeKey: template.project_id ?? 'global',
      }).unwrap();
      if (selectedTemplateId === template.id) {
        setSelectedTemplateId('');
      }
      if (editingTemplate?.id === template.id) {
        setEditingTemplate(null);
        resetTemplateForm();
      }
    } catch (err) {
      console.error('Failed to delete page template', err);
      alert('Unable to delete page template. Please try again.');
    }
  };

  const formatTemplateDimensions = (template: PageTemplate) => {
    const settings = template.template as Record<string, any>;
    const width =
      settings?.pageWidthIn ?? settings?.page_width_in ?? settings?.PageWidthIn ?? pageWidth;
    const height =
      settings?.pageHeightIn ?? settings?.page_height_in ?? settings?.PageHeightIn ?? pageHeight;
    const templateDpi = settings?.dpi ?? settings?.DPI ?? dpi;
    return `${width}" × ${height}" @ ${templateDpi} DPI`;
  };

  const handleCreatePage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTemplateId || !selectedLaidOutImageId) {
      alert('Please select both a template and a laid-out image');
      return;
    }

    try {
      await createLaidOutPage({
        projectId,
        pageTemplateId: selectedTemplateId,
        laidOutImageId: selectedLaidOutImageId,
      }).unwrap();

      // Reset selection
      setSelectedLaidOutImageId('');
      alert('Page created successfully!');
    } catch (err) {
      alert('Failed to create page: ' + (err as Error).message);
    }
  };

  const handleDeletePage = async (pageId: string) => {
    if (!window.confirm('Delete this page?')) return;

    try {
      await deleteLaidOutPage({ pageId, projectId }).unwrap();
      if (selectedPageId === pageId) {
        setSelectedPageId(null);
      }
    } catch (err) {
      alert('Failed to delete page: ' + (err as Error).message);
    }
  };

  const getPagePreviewUrl = (page: LaidOutPage, variant: string = 'thumbnail') => {
    const params = new URLSearchParams();
    if (variant) params.set('variant', variant);
    const entry = pagePreviewState[page.id];
    if (entry?.version) {
      params.set('v', entry.version);
    } else {
      const updatedAt = page.updated_at ?? page.created_at;
      if (updatedAt) {
        const parsed = Date.parse(updatedAt);
        if (!Number.isNaN(parsed)) {
          params.set('v', `${parsed}`);
        }
      }
    }
    const query = params.toString();
    const suffix = query ? `?${query}` : '';
    return `/api/laid-out-pages/${encodeURIComponent(page.id)}/preview${suffix}`;
  };

  const resolveAssetWithUrl = useCallback(
    (asset?: Asset | null) => {
      if (!asset) return null;
      const fallback = `/projects/${encodeURIComponent(projectId)}/images/${asset.filename}`;
      const url = asset.url && asset.url.trim() !== '' ? asset.url : fallback;
      return { ...asset, url };
    },
    [projectId]
  );

  const resolvePageSettings = useCallback(
    (template?: PageTemplate | null): PageLayoutResolvedSettings | null => {
      if (!template) return null;
      const settings = template.template as Record<string, unknown> | undefined;
      const pageWidthIn =
        readTemplateNumber(settings, ['pageWidthIn', 'page_width_in', 'PageWidthIn']) ?? 8.5;
      const pageHeightIn =
        readTemplateNumber(settings, ['pageHeightIn', 'page_height_in', 'PageHeightIn']) ?? 11;
      const dpiValue = readTemplateNumber(settings, ['dpi', 'DPI']) ?? 300;
      const marginTopIn =
        readTemplateNumber(settings, ['marginTopIn', 'margin_top_in', 'MarginTopIn']) ?? 0;
      const marginRightIn =
        readTemplateNumber(settings, ['marginRightIn', 'margin_right_in', 'MarginRightIn']) ?? 0;
      const marginBottomIn =
        readTemplateNumber(settings, ['marginBottomIn', 'margin_bottom_in', 'MarginBottomIn']) ?? 0;
      const marginLeftIn =
        readTemplateNumber(settings, ['marginLeftIn', 'margin_left_in', 'MarginLeftIn']) ?? 0;
      const positioning =
        readTemplateString(settings, ['positioningMode', 'positioning_mode'], 'fill')?.toLowerCase() ??
        'fill';
      const isSpread = readTemplateBoolean(settings, ['isSpread', 'is_spread'], false);
      const gutterWidthIn =
        readTemplateNumber(settings, ['gutterWidthIn', 'gutter_width_in']) ?? 0;
      const gutterOverlapIn =
        readTemplateNumber(settings, ['gutterOverlapIn', 'gutter_overlap_in']) ?? 0;
      const imageXIn = readTemplateNumber(settings, ['imageXIn', 'image_x_in']);
      const imageYIn = readTemplateNumber(settings, ['imageYIn', 'image_y_in']);
      const imageWidthIn = readTemplateNumber(settings, ['imageWidthIn', 'image_width_in']);
      const imageHeightIn = readTemplateNumber(settings, ['imageHeightIn', 'image_height_in']);
      const borderEnabled = readTemplateBoolean(settings, ['borderEnabled', 'border_enabled'], false);
      const borderColor = readTemplateString(settings, ['borderColor', 'border_color'], null) ?? null;
      const borderType = readTemplateString(settings, ['borderType', 'border_type'], null) ?? null;

      return {
        pageWidthIn,
        pageHeightIn,
        dpi: dpiValue,
        marginTopIn,
        marginRightIn,
        marginBottomIn,
        marginLeftIn,
        positioningMode:
          positioning === 'snap' || positioning === 'absolute' ? (positioning as 'snap' | 'absolute') : 'fill',
        isSpread,
        gutterWidthIn,
        gutterOverlapIn,
        imageXIn: imageXIn ?? undefined,
        imageYIn: imageYIn ?? undefined,
        imageWidthIn: imageWidthIn ?? undefined,
        imageHeightIn: imageHeightIn ?? undefined,
        borderEnabled,
        borderColor,
        borderType,
      };
    },
    [readTemplateNumber, readTemplateString, readTemplateBoolean]
  );

  const PagePreviewModeToggle: React.FC<{ size?: 'sm' | 'md' }> = ({ size = 'md' }) => {
    const padding =
      size === 'sm'
        ? 'px-2 py-1 text-[11px]'
        : 'px-3 py-1.5 text-xs';
    const baseClasses =
      'font-medium focus:outline-none transition-colors';
    const activeClasses = 'bg-primary-600 text-white';
    const inactiveClasses = 'bg-white text-gray-600 hover:bg-gray-100';
    return (
      <div className="inline-flex rounded-md border border-gray-300 bg-white shadow-sm" role="group" aria-label="Page preview mode toggle">
        <button
          type="button"
          className={`${padding} ${baseClasses} ${pagePreviewMode === 'client' ? activeClasses : inactiveClasses}`}
          aria-pressed={pagePreviewMode === 'client'}
          onClick={() => setPagePreviewMode('client')}
        >
          Client (HTML)
        </button>
        <button
          type="button"
          className={`${padding} ${baseClasses} border-l border-gray-200 ${pagePreviewMode === 'server' ? activeClasses : inactiveClasses}`}
          aria-pressed={pagePreviewMode === 'server'}
          onClick={() => setPagePreviewMode('server')}
        >
          Server (PNG)
        </button>
      </div>
    );
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">Page Layouts</h2>
          <p className="text-sm text-gray-500 mt-1">
            Create pages from laid-out images using templates
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs uppercase tracking-wide text-gray-400">
            Preview Mode
          </span>
          <PagePreviewModeToggle size="sm" />
        </div>
      </div>

      {/* Page Templates Section */}
      <div>
        <div className="flex items-center justify-between mb-6">
          <div>
            <h3 className="text-xl font-semibold text-gray-900">Page Templates</h3>
            <p className="text-sm text-gray-500 mt-1">
              Define reusable page dimensions, margins, and placement rules
            </p>
          </div>
          <Button
            variant={isCreatingTemplate || editingTemplate ? 'secondary' : 'primary'}
            onClick={() => {
              if (isCreatingTemplate || editingTemplate) {
                setIsCreatingTemplate(false);
                setEditingTemplate(null);
                resetTemplateForm();
              } else {
                setIsCreatingTemplate(true);
              }
            }}
          >
            {isCreatingTemplate || editingTemplate ? 'Cancel' : '+ Create Template'}
          </Button>
        </div>

        {!isCreatingTemplate && !editingTemplate && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {pageTemplates.map((template) => (
              <div
                key={template.id}
                className="cursor-pointer"
                onClick={() => setSelectedTemplateId(template.id)}
              >
                <Card
                  className={`border-2 transition-all ${
                    selectedTemplateId === template.id
                      ? 'border-primary-500 shadow-md'
                      : 'border-gray-200 hover:border-primary-300'
                  }`}
                >
                <CardBody className="space-y-3">
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="text-xs uppercase tracking-wide text-gray-400 mb-1">
                        {template.scope === 'global' ? '🌐 Global' : '📁 Project'}
                      </p>
                      <h4 className="text-lg font-semibold text-gray-900">{template.name}</h4>
                    </div>
                  </div>
                  {template.description && (
                    <p className="text-sm text-gray-600">{template.description}</p>
                  )}
                  <div className="text-xs text-gray-500">
                    {formatTemplateDimensions(template)}
                  </div>
                  <div className="flex space-x-2 pt-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={(event) => {
                        event.stopPropagation();
                        setSelectedTemplateId(template.id);
                      }}
                    >
                      Select
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={(event) => {
                        event.stopPropagation();
                        loadTemplateIntoForm(template);
                      }}
                    >
                      Edit
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={(event) => {
                        event.stopPropagation();
                        handleDeleteTemplate(template);
                      }}
                    >
                      Delete
                    </Button>
                  </div>
                </CardBody>
                </Card>
              </div>
            ))}
            {pageTemplates.length === 0 && (
              <div className="col-span-full text-center py-12 text-gray-500">
                <p className="text-sm">No page templates yet. Create one to get started.</p>
              </div>
            )}
          </div>
        )}

        {(isCreatingTemplate || editingTemplate) && (
          <Card>
            <CardHeader>
              <h4 className="text-lg font-semibold text-gray-900">
                {editingTemplate ? 'Edit Page Template' : 'Create Page Template'}
              </h4>
            </CardHeader>
            <CardBody>
              <form onSubmit={editingTemplate ? handleUpdateTemplate : handleCreateTemplate} className="grid lg:grid-cols-2 gap-8">
                <div className="space-y-6">
                  <div className="space-y-4">
                    <Input
                      label="Template Name"
                      value={templateName}
                      onChange={(e) => setTemplateName(e.target.value)}
                      placeholder="e.g., Letter Portrait with Borders"
                      required
                    />
                    <Input
                      label="Description (optional)"
                      value={templateDescription}
                      onChange={(e) => setTemplateDescription(e.target.value)}
                      placeholder="Describe the intended use and finish"
                    />
                    <label className="flex items-center space-x-2 text-sm font-medium text-gray-700">
                      <input
                        type="checkbox"
                        checked={isGlobalTemplate}
                        onChange={(e) => setIsGlobalTemplate(e.target.checked)}
                        disabled={!!editingTemplate}
                        className="rounded border-gray-300 text-primary-600 focus:ring-primary-500 disabled:opacity-50 disabled:cursor-not-allowed"
                      />
                      <span>Make this a global template</span>
                    </label>
                    {editingTemplate && (
                      <p className="text-xs text-gray-500 mt-1">
                        Scope cannot be changed when editing an existing template
                      </p>
                    )}
                  </div>

                  <hr className="border-gray-200" />

                  <div className="grid grid-cols-2 gap-4">
                    <Input
                      label="Page Width (in)"
                      type="number"
                      min={0.1}
                      step={0.1}
                      value={pageWidth}
                      onChange={(e) => setPageWidth(parseFloat(e.target.value) || 0)}
                    />
                    <Input
                      label="Page Height (in)"
                      type="number"
                      min={0.1}
                      step={0.1}
                      value={pageHeight}
                      onChange={(e) => setPageHeight(parseFloat(e.target.value) || 0)}
                    />
                    <Input
                      label="DPI"
                      type="number"
                      min={72}
                      step={1}
                      value={dpi}
                      onChange={(e) => setDpi(parseInt(e.target.value) || 300)}
                    />
                  </div>

                  <div className="space-y-3">
                    <label className="flex items-center space-x-2 text-sm font-medium text-gray-700">
                      <input
                        type="checkbox"
                        checked={uniformMargins}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setUniformMargins(checked);
                        if (checked) {
                          setMarginAll(marginTop);
                          setMarginRight(marginTop);
                          setMarginBottom(marginTop);
                          setMarginLeft(marginTop);
                        }
                      }}
                        className="rounded border-gray-300 text-primary-600 focus:ring-primary-500"
                      />
                      <span>Use uniform margins</span>
                    </label>
                    {uniformMargins ? (
                      <SliderInput
                        label="Margins"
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

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Positioning Mode
                    </label>
                    <select
                      value={positioningMode}
                      onChange={(e) =>
                        setPositioningMode(e.target.value as 'fill' | 'snap' | 'absolute')
                      }
                      className="w-full border border-gray-300 rounded-md px-3 py-2 focus:border-primary-500 focus:ring-1 focus:ring-primary-500"
                    >
                      <option value="fill">Fill (fit image into content area)</option>
                      <option value="snap">Snap (grid-aligned fill)</option>
                      <option value="absolute">Absolute (explicit coordinates)</option>
                    </select>
                  </div>

                  {positioningMode === 'absolute' && (
                    <div className="grid grid-cols-2 gap-4">
                      <Input
                        label="Image X (in)"
                        type="number"
                        step={0.1}
                        value={imageX}
                        onChange={(e) => setImageX(parseFloat(e.target.value) || 0)}
                      />
                      <Input
                        label="Image Y (in)"
                        type="number"
                        step={0.1}
                        value={imageY}
                        onChange={(e) => setImageY(parseFloat(e.target.value) || 0)}
                      />
                      <Input
                        label="Image Width (in)"
                        type="number"
                        min={0.1}
                        step={0.1}
                        value={imageWidth}
                        onChange={(e) => setImageWidth(parseFloat(e.target.value) || 0)}
                      />
                      <Input
                        label="Image Height (in)"
                        type="number"
                        min={0.1}
                        step={0.1}
                        value={imageHeight}
                        onChange={(e) => setImageHeight(parseFloat(e.target.value) || 0)}
                      />
                    </div>
                  )}
                </div>

                <div className="space-y-6">
                  <div>
                    <h5 className="text-sm font-semibold text-gray-700 uppercase tracking-wide mb-3">
                      Anchor Preset
                    </h5>
                    <AnchorGrid value={anchorPreset} onChange={setAnchorPreset} />
                  </div>

                  <div className="space-y-3">
                    <label className="flex items-center space-x-2 text-sm font-medium text-gray-700">
                      <input
                        type="checkbox"
                        checked={isSpread}
                        onChange={(e) => setIsSpread(e.target.checked)}
                        className="rounded border-gray-300 text-primary-600 focus:ring-primary-500"
                      />
                      <span>Combined Spread</span>
                    </label>
                    {isSpread && (
                      <div className="grid grid-cols-2 gap-4">
                        <SliderInput
                          label="Gutter Width"
                          value={gutterWidth}
                          onChange={setGutterWidth}
                          min={0}
                          max={2}
                          step={0.05}
                          unit="in"
                        />
                        <SliderInput
                          label="Gutter Overlap"
                          value={gutterOverlap}
                          onChange={setGutterOverlap}
                          min={0}
                          max={1}
                          step={0.05}
                          unit="in"
                        />
                      </div>
                    )}
                  </div>

                  <div className="space-y-3">
                    <label className="flex items-center space-x-2 text-sm font-medium text-gray-700">
                      <input
                        type="checkbox"
                        checked={borderEnabled}
                        onChange={(e) => setBorderEnabled(e.target.checked)}
                        className="rounded border-gray-300 text-primary-600 focus:ring-primary-500"
                      />
                      <span>Draw border on rendered page</span>
                    </label>
                    {borderEnabled && (
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-2">
                            Border Color
                          </label>
                          <input
                            type="color"
                            value={borderColor}
                            onChange={(e) => setBorderColor(e.target.value)}
                            className="h-10 w-full border border-gray-300 rounded-md"
                          />
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-2">
                            Border Style
                          </label>
                          <select
                            value={borderType}
                            onChange={(e) =>
                              setBorderType(e.target.value as 'plain' | 'dotted' | 'dashed' | 'corner')
                            }
                            className="w-full border border-gray-300 rounded-md px-3 py-2 focus:border-primary-500 focus:ring-1 focus:ring-primary-500"
                          >
                            <option value="plain">Plain</option>
                            <option value="dotted">Dotted</option>
                            <option value="dashed">Dashed</option>
                            <option value="corner">Corner Guides</option>
                          </select>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex justify-end space-x-3 pt-4">
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => {
                        resetTemplateForm();
                        setIsCreatingTemplate(false);
                        setEditingTemplate(null);
                        setTemplatePreviewImageId('');
                      }}
                    >
                      Cancel
                    </Button>
                    <Button type="submit">
                      {editingTemplate ? 'Save Changes' : 'Create Template'}
                    </Button>
                  </div>
                </div>

                {/* Right: Live Preview Panel */}
                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Preview with Laid-Out Image (optional)
                    </label>
                    <select
                      value={templatePreviewImageId}
                      onChange={(e) => setTemplatePreviewImageId(e.target.value)}
                      className="w-full border border-gray-300 rounded-md px-3 py-2 focus:border-primary-500 focus:ring-1 focus:ring-primary-500"
                    >
                      <option value="">⬜ None - Show page structure only</option>
                      {laidOutImages.map((img) => {
                        const asset = assetMap.get(img.asset_id);
                        const imgLayoutTemplate = imageLayoutTemplateMap.get(img.template_id);
                        return (
                          <option key={img.id} value={img.id}>
                            🖼️ {asset?.filename ?? img.id} • {imgLayoutTemplate?.name ?? 'Unknown layout'}
                          </option>
                        );
                      })}
                    </select>
                    {laidOutImages.length === 0 && (
                      <p className="text-xs text-amber-600 mt-2">
                        💡 Create laid-out images first to preview them in this template
                      </p>
                    )}
                  </div>

                  {/* Preview Panel */}
                  <div className="space-y-4">
                    {templatePreviewSettings ? (
                      <>
                        <div className="flex items-center justify-between text-sm">
                          <span className="text-gray-600 font-medium">
                            {templatePreviewImageId ? (() => {
                              const img = laidOutImages.find((i) => i.id === templatePreviewImageId);
                              const asset = img ? assetMap.get(img.asset_id) : null;
                              return asset?.filename ?? 'Selected image';
                            })() : 'No image selected'}
                          </span>
                          <span className={`text-xs font-semibold ${isComputingPreview ? 'text-amber-600' : 'text-green-600'}`}>
                            {isComputingPreview ? 'Computing…' : 'Live Preview'}
                          </span>
                        </div>
                        
                        {/* Laid-Out Image Info & Ratio Comparison */}
                        {templatePreviewImageId && (() => {
                          const previewImage = laidOutImages.find((i) => i.id === templatePreviewImageId);
                          const previewLayoutResult = previewImage?.result?.result ?? null;
                          const previewAsset = previewImage ? assetMap.get(previewImage.asset_id) : null;
                          const laidOutCanvasW = Math.round(previewLayoutResult?.canvas_rect?.w ?? 0);
                          const laidOutCanvasH = Math.round(previewLayoutResult?.canvas_rect?.h ?? 0);
                          const pageContentW = Math.round((pageWidth - (uniformMargins ? marginAll * 2 : marginLeft + marginRight)) * dpi);
                          const pageContentH = Math.round((pageHeight - (uniformMargins ? marginAll * 2 : marginTop + marginBottom)) * dpi);
                          
                          if (!previewImage || !previewLayoutResult || !previewAsset) return (
                            <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-3 text-xs text-yellow-800">
                              ⚠️ Laid-out image data not available. Preview may not reflect actual placement.
                            </div>
                          );
                          
                          const sourceRatio = previewAsset.width / previewAsset.height;
                          const laidOutRatio = laidOutCanvasW / laidOutCanvasH;
                          const pageRatio = pageContentW / pageContentH;
                          
                          const formatRatio = (ratio: number) => {
                            if (!isFinite(ratio) || ratio <= 0) return '—';
                            return ratio.toFixed(3);
                          };
                          
                          const getRatioLabel = (ratio: number) => {
                            if (!isFinite(ratio) || ratio <= 0) return '';
                            if (ratio > 1) return 'landscape';
                            if (ratio < 1) return 'portrait';
                            return 'square';
                          };
                          
                          const compareRatios = (r1: number, r2: number) => {
                            if (!isFinite(r1) || !isFinite(r2) || r1 <= 0 || r2 <= 0) return { diff: 0, pct: 0 };
                            const diff = Math.abs(r1 - r2);
                            const pct = (diff / r2) * 100;
                            return { diff, pct };
                          };
                          
                          const laidOutVsSource = compareRatios(laidOutRatio, sourceRatio);
                          const pageVsLaidOut = compareRatios(pageRatio, laidOutRatio);
                          
                          return (
                            <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 text-xs space-y-3">
                              <div className="font-semibold text-blue-900">Dimension Analysis</div>
                              
                              {/* Dimensions Grid */}
                              <div className="grid grid-cols-2 gap-2 text-blue-800">
                                <div>
                                  <div className="text-blue-600">Source Image</div>
                                  <div className="font-mono">{previewAsset.width} × {previewAsset.height} px</div>
                                </div>
                                <div>
                                  <div className="text-blue-600">Laid-Out Canvas</div>
                                  <div className="font-mono">{laidOutCanvasW} × {laidOutCanvasH} px</div>
                                </div>
                                <div>
                                  <div className="text-blue-600">Page Content Area</div>
                                  <div className="font-mono">{pageContentW} × {pageContentH} px</div>
                                </div>
                                <div>
                                  <div className="text-blue-600">Final Scale</div>
                                  <div className="font-medium">
                                    {(() => {
                                      if (laidOutCanvasW === 0 || laidOutCanvasH === 0) return '—';
                                      const scaleW = pageContentW / laidOutCanvasW;
                                      const scaleH = pageContentH / laidOutCanvasH;
                                      const scale = Math.min(scaleW, scaleH);
                                      if (scale > 1) {
                                        return `↑ ${scale.toFixed(2)}×`;
                                      } else {
                                        return `↓ ${scale.toFixed(2)}×`;
                                      }
                                    })()}
                                  </div>
                                </div>
                              </div>
                              
                              <hr className="border-blue-200" />
                              
                              {/* Aspect Ratio Comparison */}
                              <div className="space-y-2">
                                <div className="font-semibold text-blue-900">Aspect Ratio Comparison</div>
                                
                                <div className="space-y-1.5">
                                  <div className="flex items-center justify-between">
                                    <span className="text-blue-700">Source</span>
                                    <div className="flex items-center gap-2">
                                      <span className="font-mono text-blue-900">{formatRatio(sourceRatio)}</span>
                                      <span className="text-[10px] uppercase text-blue-600">{getRatioLabel(sourceRatio)}</span>
                                    </div>
                                  </div>
                                  
                                  <div className="flex items-center justify-between">
                                    <span className="text-blue-700">Laid-Out</span>
                                    <div className="flex items-center gap-2">
                                      <span className="font-mono text-blue-900">{formatRatio(laidOutRatio)}</span>
                                      <span className="text-[10px] uppercase text-blue-600">{getRatioLabel(laidOutRatio)}</span>
                                    </div>
                                  </div>
                                  
                                  {laidOutVsSource.pct > 0.1 && (
                                    <div className="text-[10px] text-orange-700 bg-orange-50 border border-orange-200 rounded px-2 py-1">
                                      ⚠️ Source was cropped by {laidOutVsSource.pct.toFixed(1)}% during image layout
                                    </div>
                                  )}
                                  
                                  <div className="flex items-center justify-between">
                                    <span className="text-blue-700">Page Content</span>
                                    <div className="flex items-center gap-2">
                                      <span className="font-mono text-blue-900">{formatRatio(pageRatio)}</span>
                                      <span className="text-[10px] uppercase text-blue-600">{getRatioLabel(pageRatio)}</span>
                                    </div>
                                  </div>
                                  
                                  {pageVsLaidOut.pct > 0.1 && (
                                    <div className="text-[10px] text-amber-700 bg-amber-50 border border-amber-200 rounded px-2 py-1">
                                      ℹ️ Laid-out image will be {pageVsLaidOut.pct.toFixed(1)}% different ratio on page (letterboxing/cropping may occur)
                                    </div>
                                  )}
                                  
                                  {laidOutVsSource.pct <= 0.1 && pageVsLaidOut.pct <= 0.1 && (
                                    <div className="text-[10px] text-green-700 bg-green-50 border border-green-200 rounded px-2 py-1">
                                      ✓ Aspect ratios match well - minimal distortion expected
                                    </div>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })()}

                        {/* Preview Canvas */}
                        {isSpread ? (
                          <>
                            {/* Full Spread Preview */}
                            <div className="space-y-2">
                              <div className="text-xs font-semibold text-gray-700 uppercase tracking-wide">
                                📖 Full Spread
                              </div>
                              <div className="flex items-center justify-center bg-gray-50 border border-gray-200 rounded p-2">
                                {(() => {
                                  const previewImage = templatePreviewImageId 
                                    ? laidOutImages.find((i) => i.id === templatePreviewImageId) 
                                    : null;
                                  const previewAsset = previewImage ? assetMap.get(previewImage.asset_id) : null;
                                  const previewAssetWithUrl = resolveAssetWithUrl(previewAsset);
                                  const previewLayoutResult = previewImage?.result?.result ?? null;
                                  return (
                                    <PageLayoutPreview
                                      asset={templatePreviewImageId ? previewAssetWithUrl : null}
                                      settings={templatePreviewSettings}
                                      layoutResult={previewLayoutResult}
                                      maxSizePx={520}
                                      minHeightPx={240}
                                      className="border-0 shadow-none bg-transparent p-0"
                                      onCanvasReady={setTemplatePreviewFullCanvas}
                                    />
                                  );
                                })()}
                              </div>
                            </div>

                            {/* Left & Right Page Client Previews */}
                            {templatePreviewComputation?.spread && templatePreviewFullCanvas && templatePreviewSettings && (
                              <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-2">
                                  <div className="text-xs font-semibold text-gray-700 uppercase tracking-wide">
                                    📄 Left Page
                                  </div>
                                  <div className="flex items-center justify-center bg-gray-50 border border-gray-200 rounded p-2">
                                    <PageSpreadSplitPreview
                                      fullPageCanvas={templatePreviewFullCanvas}
                                      spreadGeometry={templatePreviewComputation.spread}
                                      side="left"
                                      settings={templatePreviewSettings}
                                      maxSizePx={280}
                                      className="border-0 shadow-none bg-transparent p-0"
                                    />
                                  </div>
                                </div>

                                <div className="space-y-2">
                                  <div className="text-xs font-semibold text-gray-700 uppercase tracking-wide">
                                    📄 Right Page
                                  </div>
                                  <div className="flex items-center justify-center bg-gray-50 border border-gray-200 rounded p-2">
                                    <PageSpreadSplitPreview
                                      fullPageCanvas={templatePreviewFullCanvas}
                                      spreadGeometry={templatePreviewComputation.spread}
                                      side="right"
                                      settings={templatePreviewSettings}
                                      maxSizePx={280}
                                      className="border-0 shadow-none bg-transparent p-0"
                                    />
                                  </div>
                                </div>
                              </div>
                            )}

                            {/* Spread Info */}
                            <div className="bg-purple-50 border border-purple-200 rounded-lg p-3 text-xs space-y-2">
                              <div className="font-semibold text-purple-900">📖 Spread Split Calculation</div>
                              <div className="text-purple-800 space-y-1">
                                <div>• Full spread: {pageWidth}" × {pageHeight}" ({Math.round(pageWidth * dpi)} × {Math.round(pageHeight * dpi)} px)</div>
                                <div>• Gutter: {gutterWidth}" ({Math.round(gutterWidth * dpi)} px) at center</div>
                                {gutterOverlap > 0 && (
                                  <div>• Overlap: {gutterOverlap}" ({Math.round(gutterOverlap * dpi)} px) into gutter</div>
                                )}
                                {templatePreviewComputation?.spread && (
                                  <>
                                    <div className="border-t border-purple-300 mt-2 pt-2">
                                      <div className="font-semibold text-purple-900 mb-1">Split Page Sizes (with overlap):</div>
                                      <div>• Left: {(templatePreviewComputation.spread).left_page.dest_w} × {(templatePreviewComputation.spread).left_page.dest_h} px</div>
                                      <div>• Right: {(templatePreviewComputation.spread).right_page.dest_w} × {(templatePreviewComputation.spread).right_page.dest_h} px</div>
                                      {(templatePreviewComputation.spread).overlap_px > 0 && (
                                        <div className="text-[10px] text-purple-700 mt-1">
                                          Each page extends {(templatePreviewComputation.spread).overlap_px}px into the gutter area
                                        </div>
                                      )}
                                    </div>
                                  </>
                                )}
                                <div className="text-[11px] text-purple-700 mt-2 bg-purple-100 rounded px-2 py-1.5">
                                  💡 <strong>Note:</strong> Left and right previews above are client-rendered splits of the full canvas. 
                                  To see server-rendered PNG variants with gutter markers, save this template and create a page.
                                </div>
                              </div>
                            </div>
                          </>
                        ) : (
                          <div className="flex items-center justify-center bg-gray-50 border border-gray-200 rounded p-2">
                            {(() => {
                              const previewImage = templatePreviewImageId 
                                ? laidOutImages.find((i) => i.id === templatePreviewImageId) 
                                : null;
                              const previewAsset = previewImage ? assetMap.get(previewImage.asset_id) : null;
                              const previewAssetWithUrl = resolveAssetWithUrl(previewAsset);
                              const previewLayoutResult = previewImage?.result?.result ?? null;
                              return (
                                <PageLayoutPreview
                                  asset={templatePreviewImageId ? previewAssetWithUrl : null}
                                  settings={templatePreviewSettings}
                                  layoutResult={previewLayoutResult}
                                  maxSizePx={520}
                                  minHeightPx={320}
                                  className="border-0 shadow-none bg-transparent p-0"
                                />
                              );
                            })()}
                          </div>
                        )}
                        
                        <p className="text-[11px] text-gray-500 text-center md:text-left">
                          {templatePreviewImageId 
                            ? 'Preview updates instantly as you adjust template settings above.'
                            : 'Showing page structure only (no image). Select a laid-out image to see placement.'}
                        </p>
                        
                        {/* Server Computation Results */}
                        {templatePreviewComputation && (
                          <details className="bg-gray-900 text-green-200 rounded-lg overflow-hidden">
                            <summary className="cursor-pointer px-3 py-2 text-xs font-semibold hover:bg-gray-800 transition-colors flex items-center justify-between">
                              <span>🖥️ Server Computation Data (click to expand)</span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  const btn = e.currentTarget;
                                  const originalText = btn.textContent;
                                  const debugData = {
                                    timestamp: new Date().toISOString(),
                                    input: {
                                      settings: buildPreviewSettings(),
                                      laid_out_image_id: templatePreviewImageId || null,
                                    },
                                    output: templatePreviewComputation,
                                  };
                                  navigator.clipboard.writeText(JSON.stringify(debugData, null, 2))
                                    .then(() => {
                                      // Visual feedback - check if button still exists
                                      if (btn && btn.textContent !== null) {
                                        btn.textContent = '✓ Copied!';
                                        btn.classList.add('text-green-400');
                                        setTimeout(() => {
                                          if (btn && btn.textContent !== null) {
                                            btn.textContent = originalText;
                                            btn.classList.remove('text-green-400');
                                          }
                                        }, 2000);
                                      }
                                    })
                                    .catch((err) => {
                                      console.error('Failed to copy:', err);
                                      alert('Failed to copy to clipboard');
                                    });
                                }}
                                className="px-2 py-1 text-[10px] bg-gray-800 hover:bg-gray-700 rounded transition-colors"
                              >
                                📋 Copy
                              </button>
                            </summary>
                            <div className="p-3 space-y-2 text-[11px] font-mono border-t border-gray-700">
                              <div>
                                <div className="text-green-400 font-semibold mb-1">Page Dimensions</div>
                                <div className="pl-2">
                                  <div>Width: {templatePreviewComputation.page?.width_px ?? '?'} px ({templatePreviewComputation.page?.width_in ?? '?'}")</div>
                                  <div>Height: {templatePreviewComputation.page?.height_px ?? '?'} px ({templatePreviewComputation.page?.height_in ?? '?'}")</div>
                                  <div>DPI: {templatePreviewComputation.page?.dpi ?? '?'}</div>
                                </div>
                              </div>
                              <div>
                                <div className="text-green-400 font-semibold mb-1">Margins (px)</div>
                                <div className="pl-2">
                                  <div>Top: {templatePreviewComputation.margins?.top_px ?? '?'} | Right: {templatePreviewComputation.margins?.right_px ?? '?'}</div>
                                  <div>Bottom: {templatePreviewComputation.margins?.bottom_px ?? '?'} | Left: {templatePreviewComputation.margins?.left_px ?? '?'}</div>
                                </div>
                              </div>
                              <div>
                                <div className="text-green-400 font-semibold mb-1">Content Area</div>
                                <div className="pl-2">
                                  <div>X: {templatePreviewComputation.content_rect?.x ?? '?'} px</div>
                                  <div>Y: {templatePreviewComputation.content_rect?.y ?? '?'} px</div>
                                  <div>Width: {templatePreviewComputation.content_rect?.w ?? '?'} px</div>
                                  <div>Height: {templatePreviewComputation.content_rect?.h ?? '?'} px</div>
                                </div>
                              </div>
                              {templatePreviewComputation.layout_result && (
                                <div>
                                  <div className="text-green-400 font-semibold mb-1">Layout Result</div>
                                  <pre className="pl-2 text-[10px] overflow-x-auto max-h-32 overflow-y-auto">
{JSON.stringify(templatePreviewComputation.layout_result, null, 2)}
                                  </pre>
                                </div>
                              )}
                              <details className="border-t border-gray-700 pt-2">
                                <summary className="cursor-pointer text-green-400 font-semibold hover:text-green-300">
                                  Full Raw Response
                                </summary>
                                <pre className="mt-2 text-[10px] overflow-x-auto max-h-48 overflow-y-auto">
{JSON.stringify(templatePreviewComputation, null, 2)}
                                </pre>
                              </details>
                            </div>
                          </details>
                        )}
                        
                        {/* Template Summary */}
                        <div className="bg-white border border-gray-200 rounded-lg p-3 text-xs text-gray-600 space-y-1">
                          <div className="flex justify-between">
                            <span>Page Size</span>
                            <span className="font-medium text-gray-900">
                              {pageWidth}" × {pageHeight}" @ {dpi} DPI
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span>Content Area</span>
                            <span className="font-medium text-gray-900">
                              {(() => {
                                const cw = pageWidth - (uniformMargins ? marginAll * 2 : marginLeft + marginRight);
                                const ch = pageHeight - (uniformMargins ? marginAll * 2 : marginTop + marginBottom);
                                return `${cw.toFixed(2)}" × ${ch.toFixed(2)}" (${Math.round(cw * dpi)} × ${Math.round(ch * dpi)} px)`;
                              })()}
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span>Positioning</span>
                            <span className="font-medium text-gray-900 capitalize">{positioningMode}</span>
                          </div>
                          {isSpread && (
                            <div className="flex justify-between">
                              <span>Spread Mode</span>
                              <span className="font-medium text-gray-900">Yes • Gutter {gutterWidth}"</span>
                            </div>
                          )}
                          {borderEnabled && (
                            <div className="flex justify-between">
                              <span>Border</span>
                              <span className="font-medium text-gray-900 capitalize">{borderType}</span>
                            </div>
                          )}
                        </div>
                      </>
                    ) : (
                      <div className="border-2 border-gray-300 rounded-lg p-6 bg-gray-50 min-h-[500px] flex flex-col items-center justify-center">
                        <div className="text-center text-gray-400">
                          <div className="text-6xl mb-4">📄</div>
                          <p className="text-sm mb-2">
                            Select a laid-out image above to preview this page template
                          </p>
                          <div className="mt-4 text-xs text-gray-500 max-w-xs">
                            The preview shows how your page template will render laid-out images with margins and positioning
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </form>
            </CardBody>
          </Card>
        )}
      </div>

      {/* Create Page Form */}
      <Card>
        <CardHeader>
          <h3 className="text-lg font-semibold text-gray-900">Create New Page</h3>
          <p className="text-sm text-gray-500 mt-1">
            Select a template and laid-out image to see a preview before creating
          </p>
        </CardHeader>
        <CardBody>
          <form onSubmit={handleCreatePage} className="grid lg:grid-cols-2 gap-6">
            {/* Left: Form Controls */}
            <div className="space-y-6">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Page Template
                </label>
                <select
                  value={selectedTemplateId}
                  onChange={(e) => setSelectedTemplateId(e.target.value)}
                  className="w-full border border-gray-300 rounded-md px-3 py-2 focus:border-primary-500 focus:ring-1 focus:ring-primary-500"
                  required
                >
                  <option value="">Select template...</option>
                  {pageTemplates.map((tpl) => (
                    <option key={tpl.id} value={tpl.id}>
                      {tpl.name} ({tpl.scope})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-3">
                  Select Laid-Out Image
                </label>
                {laidOutImages.length === 0 ? (
                  <div className="p-4 bg-yellow-50 border border-yellow-200 rounded-lg">
                    <p className="text-sm text-yellow-800">
                      <strong>Note:</strong> You need to create laid-out images first (in the Image Layouts tab) before you can create pages.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 max-h-96 overflow-y-auto border border-gray-200 rounded-lg p-3 bg-gray-50">
                  {laidOutImages.map((img) => {
                    const imageLayoutTemplate = imageLayoutTemplateMap.get(img.template_id);
                    const layoutResult = img.result?.result ?? null;
                    const layoutScale =
                      typeof layoutResult?.scale === 'number' ? layoutResult.scale.toFixed(2) : null;
                    const imagePreviewUrl = getLaidOutImagePreviewUrl(img);
                    const isSelected = selectedLaidOutImageId === img.id;

                    return (
                      <div
                        key={img.id}
                        onClick={() => setSelectedLaidOutImageId(img.id)}
                        className={`relative cursor-pointer border-2 rounded-lg p-2 transition-all ${
                          isSelected
                            ? 'border-primary-500 bg-primary-50 shadow-md'
                            : 'border-gray-300 bg-white hover:border-primary-300'
                        }`}
                      >
                        <div className="relative aspect-[4/3] bg-gray-100 rounded overflow-hidden flex items-center justify-center border border-gray-200 mb-2">
                          {imagePreviewUrl ? (
                            <img
                              src={imagePreviewUrl}
                              alt={`Laid-out image ${img.id}`}
                              className="w-full h-full object-contain"
                              onError={(event) => {
                                (event.target as HTMLImageElement).style.display = 'none';
                              }}
                            />
                          ) : (
                            <div className="text-gray-400 text-xs">No preview</div>
                          )}
                        </div>
                        <div className="space-y-1">
                          <p className="text-xs font-medium text-gray-900 truncate">
                            {img.id.substring(0, 8)}...
                          </p>
                          <p className="text-[10px] text-gray-500 truncate">
                            {imageLayoutTemplate?.name ?? 'Unknown'}
                          </p>
                          {layoutScale && (
                            <p className="text-[10px] text-gray-400">
                              {layoutScale}×
                            </p>
                          )}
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

              <div className="flex justify-end">
                <Button type="submit" disabled={!selectedTemplateId || !selectedLaidOutImageId}>
                  Create Page
                </Button>
              </div>
            </div>

            {/* Right: Preview Panel */}
            <div className="space-y-4">
              <div className="text-sm font-semibold text-gray-700">Preview</div>
              
              {selectedTemplateId && selectedLaidOutImageId ? (
                (() => {
                  const selectedTemplate = pageTemplateMap.get(selectedTemplateId);
                  const selectedSettings = resolvePageSettings(selectedTemplate);
                  const selectedImage = laidOutImageMap.get(selectedLaidOutImageId);
                  const selectedAsset = selectedImage ? assetMap.get(selectedImage.asset_id) : null;
                  const selectedAssetWithUrl = resolveAssetWithUrl(selectedAsset);
                  const selectedLayoutResult = selectedImage?.result?.result ?? null;
                  
                  return (
                    <div className="space-y-4">
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-gray-600">
                          {selectedTemplate?.name ?? 'Template'} + {selectedAsset?.filename ?? 'Image'}
                        </span>
                        <span className="text-xs font-semibold text-green-600">
                          Preview
                        </span>
                      </div>
                      
                      <div className="flex items-center justify-center bg-gray-50 border border-gray-200 rounded p-2">
                        <PageLayoutPreview
                          asset={selectedAssetWithUrl}
                          settings={selectedSettings}
                          layoutResult={selectedLayoutResult}
                          maxSizePx={480}
                          minHeightPx={280}
                          className="border-0 shadow-none bg-transparent p-0"
                        />
                      </div>
                      
                      <div className="text-xs text-gray-600 space-y-1">
                        <div className="flex justify-between">
                          <span>Template</span>
                          <span className="font-medium text-gray-900">{selectedTemplate?.name ?? '—'}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>Image</span>
                          <span className="font-medium text-gray-900">{selectedAsset?.filename ?? '—'}</span>
                        </div>
                        {selectedSettings && (
                          <>
                            <div className="flex justify-between">
                              <span>Page Size</span>
                              <span className="font-medium text-gray-900">
                                {selectedSettings.pageWidthIn}" × {selectedSettings.pageHeightIn}" @ {selectedSettings.dpi} DPI
                              </span>
                            </div>
                            {selectedSettings.isSpread && (
                              <div className="flex justify-between">
                                <span>Mode</span>
                                <span className="font-medium text-gray-900">📖 Spread (gutter {selectedSettings.gutterWidthIn}")</span>
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  );
                })()
              ) : (
                <div className="border-2 border-dashed border-gray-300 rounded-lg p-8 bg-gray-50 flex flex-col items-center justify-center min-h-[400px]">
                  <div className="text-center text-gray-400">
                    <div className="text-5xl mb-3">👀</div>
                    <p className="text-sm font-medium mb-2">Preview Your Page</p>
                    <p className="text-xs">
                      {!selectedTemplateId && !selectedLaidOutImageId
                        ? 'Select a template and laid-out image to see a preview'
                        : !selectedTemplateId
                        ? 'Select a template to continue'
                        : 'Select a laid-out image to see the preview'}
                    </p>
                  </div>
                </div>
              )}
            </div>
          </form>
        </CardBody>
      </Card>

      {/* Pages Grid */}
      <div>
        <h3 className="text-xl font-semibold text-gray-900 mb-4">
          Pages ({laidOutPages.length})
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {laidOutPages.map((page) => {
            const template = pageTemplateMap.get(page.page_template_id);
            const pageSettingsResolved = resolvePageSettings(template);
            const laidOutImage = laidOutImageMap.get(page.laid_out_image_id);
            const asset = laidOutImage ? assetMap.get(laidOutImage.asset_id) : undefined;
            const assetWithUrl = resolveAssetWithUrl(asset);
            const imageLayoutTemplate = laidOutImage
              ? imageLayoutTemplateMap.get(laidOutImage.template_id)
              : undefined;
            const viewportLabel = formatViewportSize(template);
            const layoutResult = laidOutImage?.result?.result ?? null;
            const laidOutSize = formatRectSize(layoutResult?.target_rect);
            const layoutScale =
              typeof layoutResult?.scale === 'number' ? layoutResult.scale.toFixed(2) : null;
            const layoutMode = layoutResult?.mode;
            const imageLayoutName = imageLayoutTemplate?.name ?? 'Unknown layout';
            const imageLayoutScope = imageLayoutTemplate?.scope
              ? ` (${imageLayoutTemplate.scope})`
              : '';
            const imagePreviewUrl = laidOutImage ? getLaidOutImagePreviewUrl(laidOutImage) : null;
            return (
              <div key={page.id} onClick={() => setSelectedPageId(page.id)}>
                <Card
                  className={`cursor-pointer border-2 transition-all ${
                    selectedPageId === page.id
                      ? 'border-primary-500 shadow-md'
                      : 'border-gray-200 hover:border-primary-300'
                  }`}
                >
                  <CardBody className="space-y-3">
                    {/* Page Preview */}
                    <div className="relative bg-gray-100 rounded overflow-hidden flex items-center justify-center border border-gray-200">
                      {pagePreviewMode === 'client' ? (
                        <PageLayoutPreview
                          asset={assetWithUrl}
                          settings={pageSettingsResolved}
                          layoutResult={layoutResult}
                          maxSizePx={360}
                          minHeightPx={200}
                        />
                      ) : (
                        <>
                          <img
                            key={`${page.id}-${page.updated_at ?? page.created_at ?? ''}`}
                            src={getPagePreviewUrl(page, 'thumbnail')}
                            alt={`Page ${page.id}`}
                            className="w-full h-full object-contain border border-gray-300"
                            onLoad={() =>
                              setPagePreviewState((prev) => ({
                                ...prev,
                                [page.id]: prev[page.id]
                                  ? { ...prev[page.id]!, status: 'ready' }
                                  : {
                                      status: 'ready',
                                      version: `${Date.now()}`,
                                      updatedAt: page.updated_at ?? page.created_at ?? '',
                                    },
                              }))
                            }
                            onError={(e) => {
                              (e.target as HTMLImageElement).style.visibility = 'hidden';
                              setPagePreviewState((prev) => ({
                                ...prev,
                                [page.id]: prev[page.id]
                                  ? { ...prev[page.id]!, status: 'error' }
                                  : {
                                      status: 'error',
                                      version: `${Date.now()}`,
                                      updatedAt: page.updated_at ?? page.created_at ?? '',
                                    },
                              }));
                            }}
                          />
                          {(() => {
                            const status = pagePreviewState[page.id]?.status ?? 'loading';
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
                                    <div className="text-2xl">📄</div>
                                    <div>Preview not available</div>
                                  </div>
                                )}
                              </div>
                            );
                          })()}
                        </>
                      )}
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <p className="text-sm font-semibold text-gray-900 truncate">
                          Page {page.id.substring(0, 8)}…
                        </p>
                        {layoutMode ? (
                          <span className="text-[10px] uppercase tracking-wide text-gray-500">
                            {layoutMode}
                          </span>
                        ) : null}
                      </div>
                      <div className="grid gap-2 text-xs text-gray-600">
                        <div>
                          <p className="uppercase tracking-wide text-gray-400 font-semibold">
                            Page Template
                          </p>
                          <p className="text-gray-900">
                            {template?.name ?? 'Unknown template'}
                            <span className="ml-2 text-gray-500">{viewportLabel}</span>
                          </p>
                        </div>
                        <div>
                          <p className="uppercase tracking-wide text-gray-400 font-semibold">
                            Image Layout
                          </p>
                          <p className="text-gray-900">
                            {imageLayoutName}
                            <span className="text-gray-500">{imageLayoutScope}</span>
                            {layoutScale ? (
                              <span className="ml-2 text-gray-500">{layoutScale}×</span>
                            ) : null}
                          </p>
                        </div>
                        <div>
                          <p className="uppercase tracking-wide text-gray-400 font-semibold">
                            Laid-Out Size
                          </p>
                          <p className="text-gray-900">{laidOutSize}</p>
                        </div>
                      </div>
                      {laidOutImage ? (
                        <div className="flex items-center space-x-3 rounded-lg border border-gray-200 bg-gray-50 p-2">
                          {imagePreviewUrl ? (
                            <img
                              src={imagePreviewUrl}
                              alt={`Laid-out image ${laidOutImage.id}`}
                              className="w-14 h-14 object-contain rounded border border-gray-200 bg-white"
                              onError={(event) => {
                                (event.target as HTMLImageElement).style.display = 'none';
                              }}
                            />
                          ) : null}
                          <div className="text-[11px] text-gray-500 space-y-0.5">
                            <div className="font-mono text-gray-700">
                              {laidOutImage.id.substring(0, 8)}…
                            </div>
                            <div>
                              Layout template:{' '}
                              <span className="font-mono">
                                {laidOutImage.template_id.substring(0, 8)}…
                              </span>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <p className="text-xs text-gray-400">Laid-out image missing</p>
                      )}
                    </div>

                    <div className="flex space-x-2">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={(e) => {
                          e.stopPropagation();
                          const url = getPagePreviewUrl(page, 'full');
                          window.open(url, '_blank');
                        }}
                      >
                        View
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeletePage(page.id);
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

          {/* Empty State */}
          {laidOutPages.length === 0 && (
            <div className="col-span-full text-center py-16 border-2 border-dashed border-gray-300 rounded-lg bg-gray-50">
              <div className="text-6xl mb-4">📄</div>
              <h4 className="text-lg font-semibold text-gray-900 mb-2">No pages yet</h4>
              <p className="text-sm text-gray-600 mb-4">
                Create your first page by selecting a template and laid-out image above
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Selected Page Detail */}
      {selectedPage && (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-gray-900">Page Details</h3>
              <Button variant="secondary" size="sm" onClick={() => setSelectedPageId(null)}>
                ✕ Close
              </Button>
            </div>
          </CardHeader>
          <CardBody>
            <div className="grid lg:grid-cols-2 gap-6">
              {(() => {
                const tpl = pageTemplateMap.get(selectedPage.page_template_id);
                const settingsResolved = resolvePageSettings(tpl);
                const selectedLaidOutImage = laidOutImageMap.get(selectedPage.laid_out_image_id);
                const selectedAsset = selectedLaidOutImage
                  ? assetMap.get(selectedLaidOutImage.asset_id)
                  : undefined;
                const selectedAssetWithUrl = resolveAssetWithUrl(selectedAsset);
                const selectedLayoutResult = selectedLaidOutImage?.result?.result ?? null;
                return (
                  <div className="bg-gray-50 p-6 rounded-lg flex items-center justify-center">
                    <div className="w-full space-y-4">
                      <div className="grid gap-4 md:grid-cols-2">
                        <div className="space-y-2">
                          <div className="text-xs font-semibold uppercase tracking-wide text-gray-500 text-center md:text-left">
                            Client Preview (HTML)
                          </div>
                          <PageLayoutPreview
                            asset={selectedAssetWithUrl}
                            settings={settingsResolved}
                            layoutResult={selectedLayoutResult}
                            minHeightPx={320}
                            maxSizePx={480}
                          />
                        </div>
                        <div className="space-y-2">
                          <div className="text-xs font-semibold uppercase tracking-wide text-gray-500 text-center md:text-left">
                            Server Preview (PNG)
                          </div>
                          <div className="relative bg-white border-2 border-gray-400 shadow-lg flex items-center justify-center p-4 min-h-[320px]">
                            {selectedPage.result ? (
                              <img
                                src={getPagePreviewUrl(selectedPage, 'full')}
                                alt="Page preview"
                                className="max-w-full max-h-96 object-contain border border-gray-300 shadow-sm rounded"
                                onError={(e) => {
                                  (e.target as HTMLImageElement).style.display = 'none';
                                  (e.target as HTMLImageElement).parentElement!.innerHTML =
                                    '<div class="flex items-center justify-center h-full text-gray-400"><div class="text-center"><div class="text-4xl mb-2">📄</div><div class="text-sm">Preview not available</div></div></div>';
                                }}
                              />
                            ) : (
                              <div className="text-gray-400 text-center space-y-1">
                                <div className="text-4xl">⏳</div>
                                <p className="text-xs">Rendering preview…</p>
                              </div>
                            )}
                          </div>
                          <p className="text-[11px] text-gray-500 text-center md:text-left">
                            PNG refreshes once the backend render finishes.
                          </p>
                        </div>
                      </div>
                      <p className="text-xs text-gray-500 text-center md:text-left">
                        Client preview leverages the stored layout computation for instant feedback.
                      </p>
                      
                      {/* Spread Left/Right Variants */}
                      {settingsResolved?.isSpread && selectedPage.result && (
                        <div className="border-t pt-4 mt-4">
                          <div className="flex items-center justify-between mb-3">
                            <div className="text-sm font-semibold text-gray-700">📖 Spread Split Pages</div>
                          </div>
                          <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-2">
                              <div className="flex items-center justify-between">
                                <div className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                                  Left Page
                                </div>
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    const url = getPagePreviewUrl(selectedPage, 'left');
                                    window.open(url, '_blank');
                                  }}
                                  className="text-[10px] px-2 py-1 bg-gray-100 hover:bg-gray-200 rounded transition-colors"
                                >
                                  👁️ View
                                </button>
                              </div>
                              <div className="bg-white border border-gray-300 rounded p-2 flex items-center justify-center min-h-[200px]">
                                <img
                                  src={getPagePreviewUrl(selectedPage, 'left')}
                                  alt="Left page"
                                  className="max-w-full max-h-64 object-contain"
                                  onError={(e) => {
                                    const target = e.target as HTMLImageElement;
                                    target.parentElement!.innerHTML =
                                      '<div class="text-gray-400 text-xs text-center"><div class="text-2xl mb-1">⚠️</div><div>Left variant not available</div></div>';
                                  }}
                                />
                              </div>
                            </div>

                            <div className="space-y-2">
                              <div className="flex items-center justify-between">
                                <div className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                                  Right Page
                                </div>
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    const url = getPagePreviewUrl(selectedPage, 'right');
                                    window.open(url, '_blank');
                                  }}
                                  className="text-[10px] px-2 py-1 bg-gray-100 hover:bg-gray-200 rounded transition-colors"
                                >
                                  👁️ View
                                </button>
                              </div>
                              <div className="bg-white border border-gray-300 rounded p-2 flex items-center justify-center min-h-[200px]">
                                <img
                                  src={getPagePreviewUrl(selectedPage, 'right')}
                                  alt="Right page"
                                  className="max-w-full max-h-64 object-contain"
                                  onError={(e) => {
                                    const target = e.target as HTMLImageElement;
                                    target.parentElement!.innerHTML =
                                      '<div class="text-gray-400 text-xs text-center"><div class="text-2xl mb-1">⚠️</div><div>Right variant not available</div></div>';
                                  }}
                                />
                              </div>
                            </div>
                          </div>
                          <p className="text-[11px] text-gray-500 mt-2">
                            Server-rendered left and right pages with gutter split. Black dashed lines mark the binding edge.
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* Info */}
              <div className="space-y-4">
                <div>
                  <label className="text-sm font-medium text-gray-700">Page ID</label>
                  <p className="text-base text-gray-900 font-mono text-sm">
                    {selectedPage.id}
                  </p>
                </div>

                <div>
                  <label className="text-sm font-medium text-gray-700">Template</label>
                  <p className="text-base text-gray-900">
                    {pageTemplates.find((t) => t.id === selectedPage.page_template_id)?.name ?? 'Unknown'}
                  </p>
                </div>

                <div>
                  <label className="text-sm font-medium text-gray-700">Laid-Out Image</label>
                  <p className="text-sm text-gray-600 font-mono">
                    {selectedPage.laid_out_image_id}
                  </p>
                </div>

                <div>
                  <label className="text-sm font-medium text-gray-700">Created</label>
                  <p className="text-sm text-gray-600">
                    {new Date(selectedPage.created_at).toLocaleString()}
                  </p>
                </div>

                {selectedPage.result && (
                  <div>
                    <label className="text-sm font-medium text-gray-700">Render Result</label>
                    <pre className="text-xs text-gray-600 bg-gray-100 p-2 rounded mt-1 overflow-auto max-h-32">
                      {JSON.stringify(selectedPage.result, null, 2)}
                    </pre>
                  </div>
                )}

                <div className="pt-4 space-y-2">
                  <Button
                    variant="primary"
                    size="sm"
                    className="w-full"
                    onClick={() => {
                      const url = getPagePreviewUrl(selectedPage, 'full');
                      window.open(url, '_blank');
                    }}
                  >
                    Open Full Preview
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    className="w-full"
                    onClick={() => {
                      const url = `/api/laid-out-pages/${encodeURIComponent(selectedPage.id)}/export?variant=full`;
                      window.location.href = url;
                    }}
                  >
                    Download Page
                  </Button>
                </div>
              </div>
            </div>
          </CardBody>
        </Card>
      )}

      {/* Loading & Error States */}
      {pageTemplatesQuery.isLoading || laidOutPagesQuery.isLoading || laidOutImagesQuery.isLoading ? (
        <div className="text-center py-8 text-gray-500">
          <p>Loading...</p>
        </div>
      ) : null}

      {(pageTemplatesQuery.isError || laidOutPagesQuery.isError || laidOutImagesQuery.isError) && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4">
          <p className="text-sm text-red-800">
            <strong>Error:</strong> Failed to load data. Please refresh the page.
          </p>
        </div>
      )}
    </div>
  );
};
