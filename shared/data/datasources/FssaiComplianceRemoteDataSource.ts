import { apiClient } from '../../core/network/apiClient';
import { validateFssaiUploadFile } from '../../domain/utils/fssaiHelpers';

export interface FssaiDocumentUploadResponse {
  blobName: string;
  fileName: string;
  contentType: string;
  size: number;
}

/**
 * Dedicated client datasource matching MenzaAPI's FssaiComplianceController
 * (/api/RestaurantConfig/fssai-document and /api/RestaurantConfig/{id}/fssai-document).
 * Documents are stored in a dedicated private Azure Blob container.
 */
export class FssaiComplianceRemoteDataSource {
  async uploadDocument(file: File): Promise<FssaiDocumentUploadResponse> {
    const validationError = validateFssaiUploadFile(file);
    if (validationError) {
      throw new Error(validationError);
    }

    const formData = new FormData();
    formData.append('file', file);

    const response = await apiClient.post('/RestaurantConfig/fssai-document', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    const data = response.data || {};
    const blobName = String(data.blobName || data.BlobName || '');
    if (!blobName) {
      throw new Error('Upload did not return a valid document reference.');
    }

    return {
      blobName,
      fileName: String(data.fileName || data.FileName || file.name),
      contentType: String(data.contentType || data.ContentType || file.type || 'application/octet-stream'),
      size: Number(data.size ?? data.Size ?? file.size),
    };
  }

  async openDocumentInNewTab(restaurantId: number): Promise<void> {
    if (!restaurantId || restaurantId <= 0) {
      throw new Error('Valid restaurant ID is required to view the FSSAI certificate.');
    }

    const response = await apiClient.get(`/RestaurantConfig/${restaurantId}/fssai-document`, {
      responseType: 'blob',
      headers: { 'X-Restaurant-Id': restaurantId.toString() },
    });
    const contentType = String(response.headers?.['content-type'] || 'application/octet-stream');
    const blob = new Blob([response.data], { type: contentType });
    const objectUrl = URL.createObjectURL(blob);
    window.open(objectUrl, '_blank', 'noopener,noreferrer');
    setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
  }
}
