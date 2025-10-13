import React, { useState, useMemo } from 'react';
import { Button, Card, CardBody, CardHeader } from '../../components/ui';
import {
  useGetZinesQuery,
  useGetZineQuery,
  useGetZinePagesQuery,
  useGetLaidOutPagesQuery,
  useCreateZineMutation,
  useUpdateZineMutation,
  useDeleteZineMutation,
  useSetZinePagesMutation,
  type Zine,
  type ZinePage,
  type LaidOutPage,
} from '../../api';

interface ZineTabProps {
  projectId: string;
}

export const ZineTab: React.FC<ZineTabProps> = ({ projectId }) => {
  // Fetch data
  const zinesQuery = useGetZinesQuery({ projectId });
  const laidOutPagesQuery = useGetLaidOutPagesQuery({ projectId });

  const [createZine] = useCreateZineMutation();
  const [updateZine] = useUpdateZineMutation();
  const [deleteZine] = useDeleteZineMutation();
  const [setZinePages] = useSetZinePagesMutation();

  // Memoize data
  const zines = useMemo(() => zinesQuery.data ?? [], [zinesQuery.data]);
  const laidOutPages = useMemo(() => laidOutPagesQuery.data ?? [], [laidOutPagesQuery.data]);

  // UI state
  const [selectedZineId, setSelectedZineId] = useState<string | null>(null);
  const [isCreatingZine, setIsCreatingZine] = useState(false);
  const [newZineName, setNewZineName] = useState('');
  const [newZineDescription, setNewZineDescription] = useState('');
  const [editingPages, setEditingPages] = useState(false);
  const [pageOrder, setPageOrder] = useState<string[]>([]);

  // Fetch selected zine details
  const selectedZineQuery = useGetZineQuery(
    { zineId: selectedZineId! },
    { skip: !selectedZineId }
  );
  const selectedZine = selectedZineQuery.data?.zine;
  const selectedZinePages = selectedZineQuery.data?.pages ?? [];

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
                  const page = laidOutPages.find((p) => p.id === pageId);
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
                  {laidOutPages.map((page) => (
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
                        <p className="text-xs text-gray-500 truncate">
                          Template: {page.page_template_id.substring(0, 8)}...
                        </p>
                      </div>
                      {pageOrder.includes(page.id) && (
                        <span className="text-xs text-green-600 font-medium">Added</span>
                      )}
                    </button>
                  ))}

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

                  <div className="space-y-2">
                    <Button
                      className="w-full"
                      onClick={() => {
                        if (pageOrder.length === 0) {
                          alert('Add pages to the zine before exporting');
                          return;
                        }
                        const url = `/api/zines/${encodeURIComponent(selectedZine.id)}/export?preset=10_8_sheet_zine`;
                        window.location.href = url;
                      }}
                      disabled={pageOrder.length === 0}
                    >
                      📥 Download Zine PDF
                    </Button>

                    <Button
                      variant="secondary"
                      className="w-full"
                      onClick={() => {
                        if (pageOrder.length === 0) {
                          alert('Add pages to the zine before previewing');
                          return;
                        }
                        alert('Preview functionality coming soon!');
                      }}
                      disabled={pageOrder.length === 0}
                    >
                      👁️ Preview Export
                    </Button>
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
