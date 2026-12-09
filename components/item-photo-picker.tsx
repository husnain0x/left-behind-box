"use client";

import Image from "next/image";
import { Camera, ImagePlus, X } from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { Button } from "@/components/ui/button";
import { isItemPhotoType, maxPhotoBytes } from "@/lib/item-photo";

export interface SelectedPhoto {
  file: File;
  previewUrl: string;
}

export function ItemPhotoPicker({ photo, onChange, disabled }: {
  photo: SelectedPhoto | null;
  onChange: (photo: SelectedPhoto | null) => void;
  disabled: boolean;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const url = photo?.previewUrl;
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [photo]);

  function selectPhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;

    if ((file.type && !isItemPhotoType(file.type)) || !file.size || file.size > maxPhotoBytes) {
      setNotice("Choose a JPEG or PNG photo up to 4 MB.");
      return;
    }
    setNotice("");
    onChange({ file, previewUrl: URL.createObjectURL(file) });
  }

  return (
    <fieldset className="item-photo-picker" disabled={disabled}>
      <legend>Item photo <span>Optional</span></legend>
      <p className="field-hint">JPEG or PNG, up to 4 MB. Only signed-in staff can view it.</p>
      <input
        ref={fileInput} id="item-photo-file" className="sr-only" tabIndex={-1} aria-hidden="true"
        type="file" accept="image/jpeg,image/png,.jpg,.jpeg,.png" onChange={selectPhoto}
      />
      <input
        ref={cameraInput} id="item-photo-camera" className="sr-only" tabIndex={-1} aria-hidden="true"
        type="file" accept="image/jpeg,image/png" capture="environment" onChange={selectPhoto}
      />
      {photo && (
        <div className="photo-preview">
          <Image
            unoptimized src={photo.previewUrl} alt="Selected item photo preview" width={1600} height={1200}
            onError={() => setNotice("The preview couldn’t load. Check the file or choose another photo.")}
          />
          <span>{photo.file.name}</span>
        </div>
      )}
      <div className="photo-controls">
        <Button type="button" variant="outline" onClick={() => fileInput.current?.click()}>
          <ImagePlus aria-hidden="true" />{photo ? "Change photo" : "Choose photo"}
        </Button>
        <Button type="button" variant="outline" className="capture-photo" onClick={() => cameraInput.current?.click()}>
          <Camera aria-hidden="true" />Take photo
        </Button>
        {photo && (
          <Button type="button" variant="outline" onClick={() => {
            setNotice("");
            onChange(null);
          }}>
            <X aria-hidden="true" />Remove photo
          </Button>
        )}
      </div>
      {notice && <p className="field-error photo-notice" role="alert">{notice}</p>}
    </fieldset>
  );
}
