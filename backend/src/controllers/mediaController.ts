import { Request, Response } from 'express';
import { MediaStorageError, MediaValidationError, uploadMedia } from '../services/mediaService';
import { toAbsoluteMediaUrl } from '../utils/mediaUrl';

export function handleMediaUploadError(res: Response, error: any, context: string): void {
  if (error instanceof MediaValidationError) {
    res.status(400).json({ success: false, message: error.message });
    return;
  }
  if (error instanceof MediaStorageError) {
    console.error(`[${context}] Storage error:`, error.message);
    res.status(503).json({ success: false, message: 'Layanan penyimpanan media sedang tidak tersedia.' });
    return;
  }
  console.error(`[${context}] Error:`, error);
  res.status(500).json({ success: false, message: 'Terjadi kesalahan internal server.' });
}

export async function uploadMediaHandler(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;
  const { folder, file_name, content_type, data_base64 } = req.body || {};

  try {
    const result = await uploadMedia({
      companyId,
      folder: typeof folder === 'string' ? folder : '',
      fileName: typeof file_name === 'string' ? file_name : undefined,
      contentType: typeof content_type === 'string' ? content_type : undefined,
      dataBase64: data_base64,
    });

    res.status(201).json({
      success: true,
      data: {
        ...result,
        image_url: toAbsoluteMediaUrl(req, result.image_url),
      },
    });
  } catch (error: any) {
    handleMediaUploadError(res, error, 'MediaController.uploadMediaHandler');
  }
}
