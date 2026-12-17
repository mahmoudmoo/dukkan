'use client';

import { useMutation } from '@tanstack/react-query';
import { ImagePlus } from 'lucide-react';
import Image from 'next/image';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState, type DragEvent } from 'react';

import { ProductImage } from '@/components/catalog/product-image';
import { Button } from '@/components/ui/button';
import { imageProblemOf, type ImageProblem } from '@/lib/admin/product-form';
import { uploadProductImage } from '@/lib/admin/products-api';
import { ApiRequestError } from '@/lib/api/client';
import { isDisplayableImage } from '@/lib/catalog/image';
import { cn } from '@/lib/utils';
import { PRODUCT_IMAGE_TYPES } from '@dukkan/shared';

type UploadProblem = ImageProblem | 'uploadFailed';

function problemOfError(error: unknown): UploadProblem {
  if (error instanceof ApiRequestError && error.status === 413) return 'imageTooLarge';
  if (error instanceof ApiRequestError && error.status === 415) return 'imageType';
  return 'uploadFailed';
}

interface ImageUploadProps {
  /** The stored image URL (`''` before the first upload). */
  value: string;
  onChange: (url: string) => void;
  /** Tells the form an upload is running, so it is not saved with the old picture. */
  onBusyChange: (busy: boolean) => void;
  /** The form's own error for this field (no image yet), already translated. */
  error?: string | undefined;
}

/**
 * Product photo picker: drop a file on the dashed box or choose one. The browser checks the type
 * (JPG, PNG, WebP) and the 2 MB limit first, shows a local preview, and uploads it at once; the
 * stored URL goes into the form when the API answers. The API checks the file's bytes again.
 */
export function ImageUpload({ value, onChange, onBusyChange, error }: ImageUploadProps) {
  const t = useTranslations('admin.products.form');
  const baseId = useId();
  const labelId = `${baseId}-label`;
  const hintId = `${baseId}-hint`;
  const errorId = `${baseId}-error`;
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [problem, setProblem] = useState<UploadProblem | null>(null);
  const [dragging, setDragging] = useState(false);
  const upload = useMutation({ mutationFn: uploadProductImage });
  const busy = upload.isPending;

  useEffect(() => {
    onBusyChange(busy);
  }, [busy, onBusyChange]);

  useEffect(
    () => () => {
      if (preview !== null) URL.revokeObjectURL(preview);
    },
    [preview],
  );

  const take = (file: File | undefined) => {
    if (file === undefined) return;
    const found = imageProblemOf(file);
    if (found !== null) {
      setProblem(found);
      return;
    }
    setProblem(null);
    setPreview(URL.createObjectURL(file));
    upload.mutate(file, {
      onSuccess: (url) => {
        onChange(url);
      },
      onError: (uploadError) => {
        setPreview(null);
        setProblem(problemOfError(uploadError));
      },
    });
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    take(event.dataTransfer.files[0]);
  };

  const shown = problem === null ? error : t(`errors.${problem}`);
  const describedBy = [shown === undefined ? null : errorId, hintId].filter(Boolean).join(' ');

  return (
    <div
      role="group"
      aria-labelledby={labelId}
      aria-describedby={describedBy}
      className="flex flex-col gap-1.5"
    >
      <span id={labelId} className="text-sm font-medium">
        {t('image')}
      </span>
      {/* Dropping is a pointer shortcut; the "Choose a file" button is the keyboard way in. */}
      {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions -- drag & drop target */}
      <div
        data-testid="image-drop-zone"
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => {
          setDragging(false);
        }}
        onDrop={onDrop}
        className={cn(
          'flex flex-wrap items-center gap-4 rounded-xl border-2 border-dashed border-[#E4DEF5] bg-white p-4',
          dragging && 'border-primary bg-primary-soft',
          shown !== undefined && 'border-danger',
        )}
      >
        <div className="bg-muted relative flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-xl">
          {preview === null ? (
            isDisplayableImage(value) ? (
              <ProductImage
                src={value}
                alt={t('imagePreview')}
                fill
                sizes="80px"
                className="object-cover"
              />
            ) : (
              <ImagePlus className="text-muted-foreground size-7" aria-hidden="true" />
            )
          ) : (
            // A local `blob:` preview: nothing to optimize, and no server could fetch it anyway.
            <Image
              src={preview}
              alt={t('imagePreview')}
              fill
              unoptimized
              className="object-cover"
            />
          )}
        </div>
        <div className="flex min-w-0 flex-1 flex-col items-start gap-2">
          <p id={hintId} className="text-muted-foreground text-sm">
            {t('uploadHint')}
          </p>
          <Button
            type="button"
            variant="secondary"
            className="min-h-11 rounded-[10px]"
            loading={busy}
            onClick={() => {
              inputRef.current?.click();
            }}
          >
            {busy ? t('uploading') : t('chooseFile')}
          </Button>
          <input
            ref={inputRef}
            type="file"
            accept={PRODUCT_IMAGE_TYPES.join(',')}
            aria-label={t('image')}
            tabIndex={-1}
            className="sr-only"
            onChange={(event) => {
              take(event.target.files?.[0]);
              // The same file can be chosen again after a failed upload.
              event.target.value = '';
            }}
          />
        </div>
      </div>
      {busy ? (
        <p role="status" className="text-muted-foreground text-xs">
          {t('uploading')}
        </p>
      ) : null}
      {shown === undefined ? null : (
        <p id={errorId} role="alert" className="text-danger text-xs">
          {shown}
        </p>
      )}
    </div>
  );
}
