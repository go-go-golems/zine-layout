import React, { useState, useMemo } from 'react';
import { Button, Card, CardBody, CardHeader } from '../../components/ui';
import {
  useGetPageTemplatesQuery,
  useGetLaidOutPagesQuery,
  useGetLaidOutImagesQuery,
  useCreateLaidOutPageMutation,
  useUpdateLaidOutPageMutation,
  useDeleteLaidOutPageMutation,
  type PageTemplate,
  type LaidOutPage,
  type LaidOutImage,
} from '../../api';

interface PageLayoutsTabProps {
  projectId: string;
}

export const PageLayoutsTab: React.FC<PageLayoutsTabProps> = ({ projectId }) => {
  // Fetch data
  const pageTemplatesQuery = useGetPageTemplatesQuery({ projectId });
  const laidOutPagesQuery = useGetLaidOutPagesQuery({ projectId });
  const laidOutImagesQuery = useGetLaidOutImagesQuery({ projectId });

  const [createLaidOutPage] = useCreateLaidOutPageMutation();
  const [updateLaidOutPage] = useUpdateLaidOutPageMutation();
  const [deleteLaidOutPage] = useDeleteLaidOutPageMutation();

  // Memoize data
  const pageTemplates = useMemo(() => pageTemplatesQuery.data ?? [], [pageTemplatesQuery.data]);
  const laidOutPages = useMemo(() => laidOutPagesQuery.data ?? [], [laidOutPagesQuery.data]);
  const laidOutImages = useMemo(() => laidOutImagesQuery.data ?? [], [laidOutImagesQuery.data]);

  // UI state
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('');
  const [selectedPageId, setSelectedPageId] = useState<string | null>(null);
  const [selectedLaidOutImageId, setSelectedLaidOutImageId] = useState<string>('');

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
    return `/api/laid-out-pages/${encodeURIComponent(page.id)}/preview?variant=${variant}`;
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">Page Layouts</h2>
          <p className="text-sm text-gray-500 mt-1">
            Create pages from laid-out images using templates
          </p>
        </div>
      </div>

      {/* Create Page Form */}
      <Card>
        <CardHeader>
          <h3 className="text-lg font-semibold text-gray-900">Create New Page</h3>
        </CardHeader>
        <CardBody>
          <form onSubmit={handleCreatePage} className="grid md:grid-cols-3 gap-4">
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
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Laid-Out Image
              </label>
              <select
                value={selectedLaidOutImageId}
                onChange={(e) => setSelectedLaidOutImageId(e.target.value)}
                className="w-full border border-gray-300 rounded-md px-3 py-2 focus:border-primary-500 focus:ring-1 focus:ring-primary-500"
                required
              >
                <option value="">Select laid-out image...</option>
                {laidOutImages.map((img) => (
                  <option key={img.id} value={img.id}>
                    {img.id.substring(0, 8)}... (Asset: {img.asset_id.substring(0, 8)}...)
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-end">
              <Button type="submit" className="w-full">
                Create Page
              </Button>
            </div>
          </form>

          {laidOutImages.length === 0 && (
            <div className="mt-4 p-4 bg-yellow-50 border border-yellow-200 rounded-lg">
              <p className="text-sm text-yellow-800">
                <strong>Note:</strong> You need to create laid-out images first (in the Image Layouts tab) before you can create pages.
              </p>
            </div>
          )}
        </CardBody>
      </Card>

      {/* Pages Grid */}
      <div>
        <h3 className="text-xl font-semibold text-gray-900 mb-4">
          Pages ({laidOutPages.length})
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {laidOutPages.map((page) => {
            const template = pageTemplates.find((t) => t.id === page.page_template_id);
            const laidOutImage = laidOutImages.find((img) => img.id === page.laid_out_image_id);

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
                    <div className="aspect-[4/5] bg-gray-100 rounded overflow-hidden flex items-center justify-center border border-gray-200">
                      {page.result ? (
                        <img
                          src={getPagePreviewUrl(page, 'thumbnail')}
                          alt={`Page ${page.id}`}
                          className="w-full h-full object-cover"
                          onError={(e) => {
                            // Fallback if preview not available
                            (e.target as HTMLImageElement).style.display = 'none';
                            (e.target as HTMLImageElement).parentElement!.innerHTML = '<div class="text-gray-400 text-center"><div class="text-2xl mb-2">📄</div><div class="text-xs">Preview not available</div></div>';
                          }}
                        />
                      ) : (
                        <div className="text-gray-400 text-center">
                          <div className="text-2xl mb-2">📄</div>
                          <div className="text-xs">Rendering...</div>
                        </div>
                      )}
                    </div>

                    <div>
                      <p className="text-sm font-semibold text-gray-900 truncate">
                        Page {page.id.substring(0, 8)}...
                      </p>
                      <p className="text-xs text-gray-500 truncate">
                        Template: {template?.name ?? 'Unknown'}
                      </p>
                      <p className="text-xs text-gray-400 truncate">
                        Image: {laidOutImage?.id.substring(0, 8) ?? 'Unknown'}
                      </p>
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
              {/* Preview */}
              <div className="bg-gray-50 p-6 rounded-lg flex items-center justify-center">
                <div className="w-full max-w-sm aspect-[4/5] bg-white border-2 border-gray-300 shadow-lg rounded overflow-hidden">
                  {selectedPage.result ? (
                    <img
                      src={getPagePreviewUrl(selectedPage, 'full')}
                      alt="Page preview"
                      className="w-full h-full object-cover"
                      onError={(e) => {
                        (e.target as HTMLImageElement).style.display = 'none';
                        (e.target as HTMLImageElement).parentElement!.innerHTML = '<div class="flex items-center justify-center h-full text-gray-400"><div class="text-center"><div class="text-4xl mb-2">📄</div><div class="text-sm">Preview not available</div></div></div>';
                      }}
                    />
                  ) : (
                    <div className="flex items-center justify-center h-full">
                      <div className="text-gray-400 text-center">
                        <div className="text-4xl mb-2">⏳</div>
                        <div className="text-sm">Rendering...</div>
                      </div>
                    </div>
                  )}
                </div>
              </div>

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
