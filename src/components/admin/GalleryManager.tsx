import React, { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ImagePlus,
  Pencil,
  Replace,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  deleteObject,
  getDownloadURL,
  ref as storageRef,
  uploadBytes,
} from 'firebase/storage';
import {
  DEFAULT_SHOWCASE_GALLERY,
  GALLERY_CATEGORIES,
  GalleryCategory,
  GalleryItem,
  MAX_GALLERY_DESC_LENGTH,
  MAX_GALLERY_TITLE_LENGTH,
} from '../../types';
import {
  db,
  handleFirestoreError,
  OperationType,
  storage,
} from '../../lib/firebase';
import { SafeImage } from '../SafeImage';
import { ConfirmDialog } from '../ConfirmDialog';

interface GalleryManagerProps {
  items: GalleryItem[];
}

export const GalleryManager: React.FC<GalleryManagerProps> = ({ items }) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);

  const [uploading, setUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Pending new upload metadata
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newCategory, setNewCategory] = useState<GalleryCategory>('Suites');
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);

  // Edit modal state
  const [editingItem, setEditingItem] = useState<GalleryItem | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editCategory, setEditCategory] = useState<GalleryCategory>('Suites');
  const [savingEdit, setSavingEdit] = useState(false);

  // Replace state
  const [replacingItem, setReplacingItem] = useState<GalleryItem | null>(null);

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<GalleryItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [importingDefaults, setImportingDefaults] = useState(false);

  const isUsingStarter = items.length === 0;
  const effectiveItems: GalleryItem[] = isUsingStarter
    ? DEFAULT_SHOWCASE_GALLERY.map((item, idx) => ({
        ...item,
        id: `starter-${idx}`,
      }))
    : items;

  const ensureFirestoreGallery = async (targetStarterId?: string): Promise<string | null> => {
    if (!isUsingStarter) return targetStarterId || null;
    const batch = writeBatch(db);
    let mappedId: string | null = null;
    DEFAULT_SHOWCASE_GALLERY.forEach((item, idx) => {
      const docRef = doc(collection(db, 'gallery'));
      if (targetStarterId === `starter-${idx}`) mappedId = docRef.id;
      batch.set(docRef, {
        ...item,
        order: idx,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();
    return mappedId;
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMsg('');
    const list = Array.from(e.target.files || []);
    const valid = list.filter((f) => f.type.startsWith('image/') && f.size <= 10 * 1024 * 1024);
    if (valid.length < list.length) {
      setErrorMsg('Only image files under 10 MB are accepted.');
    }
    setSelectedFiles(valid);
    setPreviews(valid.map((f) => URL.createObjectURL(f)));
  };

  const clearPendingUpload = () => {
    previews.forEach((p) => URL.revokeObjectURL(p));
    setSelectedFiles([]);
    setPreviews([]);
    setNewTitle('');
    setNewDesc('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedFiles.length === 0) {
      setErrorMsg('Please choose at least one image to upload.');
      return;
    }

    setErrorMsg('');
    setUploading(true);
    let nextOrder = items.reduce((max, it) => Math.max(max, it.order), -1) + 1;

    try {
      for (let i = 0; i < selectedFiles.length; i++) {
        const file = selectedFiles[i];
        setUploadStatus(`Uploading ${i + 1} of ${selectedFiles.length}...`);
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        const path = `gallery/${Date.now()}_${i}_${safeName}`;
        const fileRef = storageRef(storage, path);
        await uploadBytes(fileRef, file, { contentType: file.type });
        const downloadUrl = await getDownloadURL(fileRef);

        const titleBase =
          selectedFiles.length === 1 && newTitle.trim()
            ? newTitle.trim()
            : file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ');

        await addDoc(collection(db, 'gallery'), {
          title: titleBase.slice(0, MAX_GALLERY_TITLE_LENGTH) || 'Accommodation Photo',
          description: newDesc.trim().slice(0, MAX_GALLERY_DESC_LENGTH),
          category: newCategory,
          imageUrl: downloadUrl,
          storagePath: path,
          order: nextOrder,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        nextOrder += 1;
      }

      clearPendingUpload();
      setUploadStatus('Photos uploaded and published to the live gallery.');
      setTimeout(() => setUploadStatus(''), 4000);
    } catch (err) {
      console.error('Upload error:', err);
      setErrorMsg(
        'Upload failed. Ensure Firebase Storage is enabled for this project and you are signed in as admin.'
      );
    } finally {
      setUploading(false);
    }
  };

  const handleImportDefaults = async () => {
    setErrorMsg('');
    setImportingDefaults(true);
    try {
      const batch = writeBatch(db);
      DEFAULT_SHOWCASE_GALLERY.forEach((item, idx) => {
        const docRef = doc(collection(db, 'gallery'));
        batch.set(docRef, {
          ...item,
          order: items.length + idx,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
      await batch.commit();
      setUploadStatus('Default showcase photographs imported into Firestore.');
      setTimeout(() => setUploadStatus(''), 4000);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err || '');
      if (msg.includes('permission-denied') || msg.includes('Missing or insufficient permissions')) {
        setErrorMsg('Please click "Connect Google Account" at the top of the dashboard to save gallery changes.');
      } else {
        handleFirestoreError(err, OperationType.WRITE, 'gallery');
      }
    } finally {
      setImportingDefaults(false);
    }
  };

  const startEdit = (item: GalleryItem) => {
    setEditingItem(item);
    setEditTitle(item.title);
    setEditDesc(item.description);
    setEditCategory(item.category);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;
    if (!editTitle.trim()) {
      setErrorMsg('Image title cannot be empty.');
      return;
    }
    setSavingEdit(true);
    try {
      const realId = editingItem.id.startsWith('starter-')
        ? await ensureFirestoreGallery(editingItem.id)
        : editingItem.id;
      if (!realId) return;
      await updateDoc(doc(db, 'gallery', realId), {
        title: editTitle.trim().slice(0, MAX_GALLERY_TITLE_LENGTH),
        description: editDesc.trim().slice(0, MAX_GALLERY_DESC_LENGTH),
        category: editCategory,
        updatedAt: serverTimestamp(),
      });
      setEditingItem(null);
      setUploadStatus('Image title and description saved.');
      setTimeout(() => setUploadStatus(''), 3500);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err || '');
      if (msg.includes('permission-denied') || msg.includes('Missing or insufficient permissions')) {
        setErrorMsg('Please click "Connect Google Account" at the top of the dashboard to edit images.');
        setEditingItem(null);
      } else {
        handleFirestoreError(err, OperationType.UPDATE, `gallery/${editingItem.id}`);
      }
    } finally {
      setSavingEdit(false);
    }
  };

  const handleReplaceFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !replacingItem) return;
    if (!file.type.startsWith('image/') || file.size > 10 * 1024 * 1024) {
      setErrorMsg('Please select a valid image under 10 MB.');
      return;
    }

    setUploading(true);
    setUploadStatus(`Replacing "${replacingItem.title}"...`);
    try {
      const realId = replacingItem.id.startsWith('starter-')
        ? await ensureFirestoreGallery(replacingItem.id)
        : replacingItem.id;
      if (!realId) return;

      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const newPath = `gallery/${Date.now()}_${safeName}`;
      const newRef = storageRef(storage, newPath);
      await uploadBytes(newRef, file, { contentType: file.type });
      const newUrl = await getDownloadURL(newRef);

      const oldPath = replacingItem.storagePath;
      await updateDoc(doc(db, 'gallery', realId), {
        imageUrl: newUrl,
        storagePath: newPath,
        updatedAt: serverTimestamp(),
      });

      if (oldPath) {
        await deleteObject(storageRef(storage, oldPath)).catch(() => {});
      }

      setUploadStatus('Photograph replaced successfully.');
      setTimeout(() => setUploadStatus(''), 4000);
    } catch (err) {
      console.error('Replace error:', err);
      setErrorMsg('Could not replace photograph. Check Firebase Storage permissions.');
    } finally {
      setReplacingItem(null);
      if (replaceInputRef.current) replaceInputRef.current.value = '';
      setUploading(false);
    }
  };

  const handleReorder = async (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= effectiveItems.length) return;
    try {
      if (isUsingStarter) {
        const batch = writeBatch(db);
        const reordered = [...effectiveItems];
        const [moved] = reordered.splice(index, 1);
        reordered.splice(targetIdx, 0, moved);
        reordered.forEach((item, idx) => {
          batch.set(doc(collection(db, 'gallery')), {
            title: item.title,
            description: item.description,
            category: item.category,
            imageUrl: item.imageUrl,
            order: idx,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        });
        await batch.commit();
        return;
      }
      const current = items[index];
      const swap = items[targetIdx];
      const batch = writeBatch(db);
      batch.update(doc(db, 'gallery', current.id), {
        order: targetIdx,
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'gallery', swap.id), {
        order: index,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err || '');
      if (msg.includes('permission-denied') || msg.includes('Missing or insufficient permissions')) {
        setErrorMsg('Please click "Connect Google Account" at the top of the dashboard to reorder images.');
      } else {
        handleFirestoreError(err, OperationType.WRITE, 'gallery');
      }
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const realId = deleteTarget.id.startsWith('starter-')
        ? await ensureFirestoreGallery(deleteTarget.id)
        : deleteTarget.id;
      if (!realId) return;
      await deleteDoc(doc(db, 'gallery', realId));
      if (deleteTarget.storagePath) {
        await deleteObject(storageRef(storage, deleteTarget.storagePath)).catch(() => {});
      }
      setDeleteTarget(null);
      setUploadStatus('Photograph removed from gallery.');
      setTimeout(() => setUploadStatus(''), 3500);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err || '');
      if (msg.includes('permission-denied') || msg.includes('Missing or insufficient permissions')) {
        setDeleteTarget(null);
        setErrorMsg('Please click "Connect Google Account" at the top of the dashboard to delete images.');
      } else {
        handleFirestoreError(err, OperationType.DELETE, `gallery/${deleteTarget.id}`);
      }
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Hidden input for replacing an existing photo */}
      <input
        ref={replaceInputRef}
        type="file"
        accept="image/*"
        onChange={handleReplaceFile}
        className="hidden"
      />

      {/* Upload Form */}
      <form
        onSubmit={handleUpload}
        className="border border-[#E5E2DC] dark:border-[#1F2A3E] bg-white dark:bg-[#101726] p-6 space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-semibold text-[#0B1220] dark:text-[#F8FAFC]">
              Add More Images (Title &amp; Description)
            </h2>
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5">
              Upload new room photos to Firebase Storage—changes appear live on the customer website.
            </p>
          </div>
          {isUsingStarter && (
            <button
              type="button"
              onClick={handleImportDefaults}
              disabled={importingDefaults}
              className="inline-flex items-center gap-2 border border-[#C9A14A] text-[#8D6820] dark:text-[#D9B86A] hover:bg-[#C9A14A]/10 px-4 py-2 text-xs font-medium whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              <ImagePlus className="w-4 h-4" />
              {importingDefaults ? 'Saving...' : 'Sync All to Database'}
            </button>
          )}
        </div>

        <div className="grid md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-[#475569] dark:text-[#CBD5E1] mb-1.5">
              Image Title
            </label>
            <input
              type="text"
              maxLength={MAX_GALLERY_TITLE_LENGTH}
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="e.g., First Floor Family Suite"
              className="w-full border border-[#CBD5E1] dark:border-[#26344E] bg-[#FCFCFB] dark:bg-[#090D16] px-3 py-2 text-sm focus:outline-none focus:border-[#A87E2D]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#475569] dark:text-[#CBD5E1] mb-1.5">
              Category
            </label>
            <select
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value as GalleryCategory)}
              className="w-full border border-[#CBD5E1] dark:border-[#26344E] bg-[#FCFCFB] dark:bg-[#090D16] px-3 py-2 text-sm focus:outline-none focus:border-[#A87E2D]"
            >
              {GALLERY_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#475569] dark:text-[#CBD5E1] mb-1.5">
              Select Photos (Multiple allowed)
            </label>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              onChange={handleFileSelect}
              className="w-full text-xs text-[#475569] dark:text-[#CBD5E1] file:mr-3 file:py-1.5 file:px-3 file:border-0 file:text-xs file:font-medium file:bg-[#0B1220] file:text-white dark:file:bg-[#D9B86A] dark:file:text-[#0B1220] cursor-pointer"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-[#475569] dark:text-[#CBD5E1] mb-1.5">
            Description (Optional)
          </label>
          <input
            type="text"
            maxLength={MAX_GALLERY_DESC_LENGTH}
            value={newDesc}
            onChange={(e) => setNewDesc(e.target.value)}
            placeholder="Brief caption shown below the photograph..."
            className="w-full border border-[#CBD5E1] dark:border-[#26344E] bg-[#FCFCFB] dark:bg-[#090D16] px-3 py-2 text-sm focus:outline-none focus:border-[#A87E2D]"
          />
        </div>

        {previews.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-3">
            {previews.map((src, i) => (
              <div key={src} className="relative aspect-[4/3] border border-[#E5E2DC] dark:border-[#1F2A3E] overflow-hidden">
                <img src={src} alt={`Preview ${i + 1}`} className="w-full h-full object-cover" />
              </div>
            ))}
          </div>
        )}

        {errorMsg && (
          <p className="text-xs font-medium text-[#991B1B] dark:text-[#FCA5A5]">{errorMsg}</p>
        )}
        {uploadStatus && (
          <p className="text-xs font-medium text-[#166534] dark:text-[#86EFAC]">{uploadStatus}</p>
        )}

        <div className="flex items-center gap-3">
          <button
            type="submit"
            disabled={uploading || selectedFiles.length === 0}
            className="inline-flex items-center gap-2 bg-[#0B1220] dark:bg-[#D9B86A] text-white dark:text-[#0B1220] px-5 py-2.5 text-sm font-medium hover:opacity-90 disabled:opacity-40 cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            {uploading ? 'Uploading...' : `Upload ${selectedFiles.length || ''} Photo${selectedFiles.length === 1 ? '' : 's'}`}
          </button>
          {selectedFiles.length > 0 && (
            <button
              type="button"
              onClick={clearPendingUpload}
              className="px-4 py-2.5 text-sm text-[#475569] dark:text-[#94A3B8] hover:underline cursor-pointer"
            >
              Clear selection
            </button>
          )}
        </div>
      </form>

      {/* Live Gallery Grid */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-display text-2xl font-semibold text-[#0B1220] dark:text-[#F8FAFC]">
            Existing Gallery Images ({effectiveItems.length})
          </h3>
          {isUsingStarter && (
            <span className="text-xs text-[#64748B] dark:text-[#94A3B8]">
              Click Edit, Replace, or Delete on any image to customize it live
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5">
          {effectiveItems.map((item, idx) => (
            <div
              key={item.id}
              className="rounded-2xl border border-[#C9A14A]/45 dark:border-[#C9A14A]/35 bg-white dark:bg-[#101726] p-2.5 flex flex-col"
            >
              <div className="aspect-[4/5] overflow-hidden rounded-xl bg-[#F1EFEA] dark:bg-[#131C31]">
                <SafeImage
                  src={item.imageUrl}
                  alt={item.title}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-3.5 flex-1 flex flex-col justify-between gap-4">
                <div>
                  <p className="text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                    #{idx + 1} · {item.category}
                  </p>
                  <h4 className="mt-1 font-display text-xl font-semibold text-[#0B1220] dark:text-[#F8FAFC]">
                    {item.title}
                  </h4>
                  {item.description && (
                    <p className="mt-1 text-xs text-[#475569] dark:text-[#94A3B8] line-clamp-2">
                      {item.description}
                    </p>
                  )}
                </div>

                <div className="pt-3 border-t border-[#E5E2DC] dark:border-[#1F2A3E] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleReorder(idx, -1)}
                      disabled={idx === 0}
                      aria-label="Move up"
                      className="p-1.5 rounded border border-[#E5E2DC] dark:border-[#1F2A3E] hover:bg-[#F4F2ED] dark:hover:bg-[#1A243A] disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleReorder(idx, 1)}
                      disabled={idx === effectiveItems.length - 1}
                      aria-label="Move down"
                      className="p-1.5 rounded border border-[#E5E2DC] dark:border-[#1F2A3E] hover:bg-[#F4F2ED] dark:hover:bg-[#1A243A] disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => startEdit(item)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded text-xs font-medium border border-[#C9A14A]/50 text-[#8D6820] dark:text-[#D9B86A] hover:bg-[#C9A14A]/10 cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setReplacingItem(item);
                        replaceInputRef.current?.click();
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded text-xs font-medium border border-[#E5E2DC] dark:border-[#1F2A3E] hover:bg-[#F4F2ED] dark:hover:bg-[#1A243A] cursor-pointer"
                    >
                      <Replace className="w-3 h-3" />
                      Replace
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(item)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded text-xs font-medium border border-[#991B1B]/30 text-[#991B1B] dark:text-[#FCA5A5] hover:bg-[#991B1B]/10 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      Delete
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Edit Modal */}
      {editingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handleSaveEdit}
            className="w-full max-w-md border border-[#E5E2DC] dark:border-[#1F2A3E] bg-white dark:bg-[#101726] p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-2xl font-semibold">Edit Photo Details</h3>
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="p-1 text-[#64748B] hover:text-[#0F172A] dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Title</label>
              <input
                type="text"
                required
                maxLength={MAX_GALLERY_TITLE_LENGTH}
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="w-full border border-[#CBD5E1] dark:border-[#26344E] bg-[#FCFCFB] dark:bg-[#090D16] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Category</label>
              <select
                value={editCategory}
                onChange={(e) => setEditCategory(e.target.value as GalleryCategory)}
                className="w-full border border-[#CBD5E1] dark:border-[#26344E] bg-[#FCFCFB] dark:bg-[#090D16] px-3 py-2 text-sm"
              >
                {GALLERY_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Description</label>
              <textarea
                rows={3}
                maxLength={MAX_GALLERY_DESC_LENGTH}
                value={editDesc}
                onChange={(e) => setEditDesc(e.target.value)}
                className="w-full border border-[#CBD5E1] dark:border-[#26344E] bg-[#FCFCFB] dark:bg-[#090D16] px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="px-4 py-2 text-sm border border-[#E5E2DC] dark:border-[#1F2A3E] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="inline-flex items-center gap-1.5 bg-[#0B1220] dark:bg-[#D9B86A] text-white dark:text-[#0B1220] px-5 py-2 text-sm font-medium cursor-pointer disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                {savingEdit ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Photograph"
        description={`Are you sure you want to permanently remove "${deleteTarget?.title}" from the gallery?`}
        confirmLabel="Delete Photo"
        destructive
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
