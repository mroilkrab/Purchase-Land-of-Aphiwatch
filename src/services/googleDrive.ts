import { LandPlot, LandPlotImage, PortfolioSettings } from '../types/land';

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  webViewLink?: string;
  createdTime?: string;
  modifiedTime?: string;
  size?: string;
}

export interface DrivePortfolioSyncResult {
  folderId: string | null;
  folderWebViewLink?: string;
  liveFileId: string;
  liveFileName: string;
  liveFileWebViewLink?: string;
  liveFileAction: 'created' | 'updated';
  plotFolderId?: string;
  plotFolderWebViewLink?: string;
  plotFileWebViewLink?: string;
  updatedMutatedPlot?: LandPlot;
  updatedAt: string;
}

const escapeDriveQueryLiteral = (value: string): string =>
  value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");

/**
 * Extracts a Google Drive Folder ID from a URL or bare ID string.
 */
export const extractDriveFolderIdFromUrl = (input?: string): string | null => {
  if (!input) return null;
  const trimmed = input.trim();
  if (!trimmed) return null;

  const folderMatch = trimmed.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  if (folderMatch?.[1]) return folderMatch[1];

  const idParamMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (idParamMatch?.[1]) return idParamMatch[1];

  if (/^[a-zA-Z0-9_-]{12,}$/.test(trimmed) && !trimmed.includes('http')) {
    return trimmed;
  }
  return null;
};

const handleDriveHttpError = async (res: Response, fallbackMsg: string): Promise<never> => {
  if (res.status === 401) {
    throw new Error('เซสชัน Google หมดอายุ กรุณาเข้าสู่ระบบ Google ใหม่อีกครั้ง');
  }
  const errBody = await res.json().catch(() => ({}));
  const apiMsg = errBody?.error?.message || '';
  if (res.status === 403 && apiMsg.toLowerCase().includes('scope')) {
    throw new Error(`Request had insufficient authentication scopes (${apiMsg})`);
  }
  throw new Error(apiMsg || fallbackMsg);
};

/**
 * Ensures a folder exists in Google Drive and returns both its ID and webViewLink.
 */
export const ensureDriveFolderWithLink = async (
  accessToken: string,
  folderName: string = 'Land_Portfolio_Manager',
  parentFolderId?: string | null
): Promise<{ folderId: string; webViewLink: string } | null> => {
  try {
    const escapedName = escapeDriveQueryLiteral(folderName);
    let query = `name = '${escapedName}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;
    if (parentFolderId && parentFolderId.trim()) {
      query += ` and '${escapeDriveQueryLiteral(parentFolderId.trim())}' in parents`;
    }

    const searchRes = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(query)}&fields=files(id,name,webViewLink)`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );

    if (searchRes.ok) {
      const searchData = await searchRes.json();
      if (searchData.files && searchData.files.length > 0) {
        const found = searchData.files[0];
        return {
          folderId: found.id,
          webViewLink: found.webViewLink || `https://drive.google.com/drive/folders/${found.id}`,
        };
      }
    } else if (searchRes.status === 401 || searchRes.status === 403) {
      await handleDriveHttpError(searchRes, 'ไม่สามารถค้นหาโฟลเดอร์ใน Google Drive ได้');
    }

    const createPayload: { name: string; mimeType: string; parents?: string[] } = {
      name: folderName,
      mimeType: 'application/vnd.google-apps.folder',
    };
    if (parentFolderId && parentFolderId.trim()) {
      createPayload.parents = [parentFolderId.trim()];
    }

    const createRes = await fetch(
      'https://www.googleapis.com/drive/v3/files?fields=id,name,webViewLink',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(createPayload),
      }
    );

    if (createRes.ok) {
      const folderData = await createRes.json();
      return {
        folderId: folderData.id,
        webViewLink: folderData.webViewLink || `https://drive.google.com/drive/folders/${folderData.id}`,
      };
    } else if (createRes.status === 401 || createRes.status === 403) {
      await handleDriveHttpError(createRes, 'ไม่สามารถสร้างโฟลเดอร์ใน Google Drive ได้');
    }

    return null;
  } catch (err: any) {
    if (
      err?.message?.includes('เซสชัน Google หมดอายุ') ||
      err?.message?.toLowerCase().includes('insufficient authentication scopes')
    ) {
      throw err;
    }
    console.warn('Could not ensure Drive folder, falling back:', err);
    return null;
  }
};

/**
 * Searches for an existing folder or creates a new one in Google Drive (returns ID)
 */
export const ensureDriveFolder = async (
  accessToken: string,
  folderName: string = 'Land_Portfolio_Manager'
): Promise<string | null> => {
  const res = await ensureDriveFolderWithLink(accessToken, folderName);
  return res?.folderId || null;
};

/**
 * Resolves the target Google Drive folder for the portfolio.
 * If settings.googleDriveFolderUrl points to an accessible folder, uses it;
 * otherwise ensures/creates `Land_Portfolio_Manager`.
 */
export const resolvePortfolioDriveFolder = async (
  accessToken: string,
  configuredFolderUrl?: string
): Promise<{ folderId: string; webViewLink: string } | null> => {
  const configuredId = extractDriveFolderIdFromUrl(configuredFolderUrl);
  if (configuredId) {
    try {
      const metaRes = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(configuredId)}?fields=id,name,mimeType,webViewLink,trashed`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
        }
      );
      if (metaRes.ok) {
        const meta = await metaRes.json();
        if (
          !meta.trashed &&
          meta.mimeType === 'application/vnd.google-apps.folder' &&
          meta.id
        ) {
          return {
            folderId: meta.id,
            webViewLink: meta.webViewLink || `https://drive.google.com/drive/folders/${meta.id}`,
          };
        }
      } else if (metaRes.status === 401) {
        await handleDriveHttpError(metaRes, 'เซสชัน Google หมดอายุ');
      }
    } catch (err: any) {
      if (err?.message?.includes('เซสชัน Google หมดอายุ')) {
        throw err;
      }
      // Fall through to app-managed folder if configured folder isn't accessible via drive.file scope
    }
  }

  return ensureDriveFolderWithLink(accessToken, 'Land_Portfolio_Manager');
};

/**
 * Ensures a dedicated folder for an individual land plot inside the main Land Portfolio folder
 * Example: "Land_Portfolio_Manager / [แปลงที่ 01] ที่ดินสันทราย เชียงใหม่"
 */
export const ensureLandPlotDriveFolder = async (
  accessToken: string,
  plotOrderNumber: number,
  plotTitle: string,
  mainFolderName: string = 'Land_Portfolio_Manager',
  parentFolderIdOverride?: string | null
): Promise<{ folderId: string; webViewLink: string } | null> => {
  try {
    let parentFolderId = parentFolderIdOverride || null;
    if (!parentFolderId) {
      const parentRes = await ensureDriveFolderWithLink(accessToken, mainFolderName);
      parentFolderId = parentRes?.folderId || null;
    }

    const sanitizedTitle = (plotTitle || 'ไม่ระบุชื่อแปลง')
      .replace(/['"\\]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 70);
    const subfolderName = `[แปลงที่ ${plotOrderNumber.toString().padStart(2, '0')}] ${sanitizedTitle}`;

    return await ensureDriveFolderWithLink(accessToken, subfolderName, parentFolderId);
  } catch (err: any) {
    if (
      err?.message?.includes('เซสชัน Google หมดอายุ') ||
      err?.message?.toLowerCase().includes('insufficient authentication scopes')
    ) {
      throw err;
    }
    console.error('Failed to ensure land plot Drive folder:', err);
    return null;
  }
};

/**
 * Creates or updates (in-place PATCH) a JSON file inside Google Drive.
 */
export const upsertDriveJsonFile = async (
  accessToken: string,
  options: {
    folderId?: string | null;
    fileName: string;
    data: unknown;
    existingFileId?: string | null;
  }
): Promise<{
  fileId: string;
  fileName: string;
  webViewLink?: string;
  modifiedTime?: string;
  action: 'created' | 'updated';
}> => {
  const { folderId, fileName, data, existingFileId } = options;
  const fileContent = JSON.stringify(data, null, 2);

  let targetFileId = existingFileId || null;

  // Search for existing file with the same name inside folderId (or root)
  if (!targetFileId) {
    const escapedName = escapeDriveQueryLiteral(fileName);
    let q = `name = '${escapedName}' and trashed = false`;
    if (folderId && folderId.trim()) {
      q += ` and '${escapeDriveQueryLiteral(folderId.trim())}' in parents`;
    }
    const searchRes = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name,webViewLink)&orderBy=modifiedTime desc`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    if (searchRes.ok) {
      const searchData = await searchRes.json();
      if (searchData.files && searchData.files.length > 0) {
        targetFileId = searchData.files[0].id;
      }
    } else if (searchRes.status === 401 || searchRes.status === 403) {
      await handleDriveHttpError(searchRes, 'ไม่สามารถตรวจสอบไฟล์ใน Google Drive ได้');
    }
  }

  const boundary = '-------314159265358979323846Upsert';
  const delimiter = `\r\n--${boundary}\r\n`;
  const closeDelimiter = `\r\n--${boundary}--`;

  const metadata: { name: string; mimeType: string; parents?: string[] } = {
    name: fileName,
    mimeType: 'application/json',
  };
  if (!targetFileId && folderId && folderId.trim()) {
    metadata.parents = [folderId.trim()];
  }

  const multipartBody =
    delimiter +
    'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
    JSON.stringify(metadata) +
    delimiter +
    'Content-Type: application/json\r\n\r\n' +
    fileContent +
    closeDelimiter;

  const isUpdate = Boolean(targetFileId);
  const uploadUrl = isUpdate
    ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(targetFileId!)}?uploadType=multipart&fields=id,name,webViewLink,modifiedTime`
    : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink,modifiedTime';

  const uploadRes = await fetch(uploadUrl, {
    method: isUpdate ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body: multipartBody,
  });

  if (!uploadRes.ok) {
    // If PATCH failed with 404 (file deleted manually in Drive), recreate via POST
    if (isUpdate && uploadRes.status === 404) {
      return upsertDriveJsonFile(accessToken, {
        folderId,
        fileName,
        data,
        existingFileId: null,
      });
    }
    await handleDriveHttpError(uploadRes, 'ไม่สามารถบันทึกไฟล์ไปยัง Google Drive ได้');
  }

  const result = await uploadRes.json();
  return {
    fileId: result.id,
    fileName: result.name || fileName,
    webViewLink: result.webViewLink || `https://drive.google.com/file/d/${result.id}/view`,
    modifiedTime: result.modifiedTime,
    action: isUpdate ? 'updated' : 'created',
  };
};

/**
 * Strips huge inline base64 data URLs from Drive JSON snapshots while keeping metadata & Drive links.
 */
const sanitizePlotsForDriveSnapshot = (plots: LandPlot[]): LandPlot[] => {
  return plots.map((plot) => ({
    ...plot,
    images: plot.images?.map((img) => ({
      ...img,
      url:
        img.url && img.url.startsWith('data:') && img.url.length > 2000
          ? img.driveWebViewLink || `[image_stored_in_drive_or_local_${img.id}]`
          : img.url,
    })),
  }));
};

/**
 * Uploads an image (base64 Data URL) directly into the plot's Google Drive folder
 */
export const uploadPlotImageToDrive = async (
  accessToken: string,
  folderId: string,
  imageDataUrl: string,
  imageName: string
): Promise<{ fileId: string; fileName: string; webViewLink?: string; thumbnailLink?: string }> => {
  const matches = imageDataUrl.match(/^data:([A-Za-z-+/]+);base64,(.+)$/);
  let mimeType = 'image/jpeg';
  let base64Data = imageDataUrl;

  if (matches && matches.length === 3) {
    mimeType = matches[1];
    base64Data = matches[2];
  }

  const binaryString = atob(base64Data);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }

  const cleanFileName =
    imageName.endsWith('.jpg') || imageName.endsWith('.png')
      ? imageName
      : `${imageName}_${Date.now().toString().slice(-4)}.jpg`;

  const metadata = {
    name: cleanFileName,
    mimeType: mimeType,
    parents: [folderId],
  };

  const boundary = '-------314159265358979323846Img';
  const delimiter = `\r\n--${boundary}\r\n`;
  const closeDelimiter = `\r\n--${boundary}--`;

  const metadataPart =
    delimiter +
    'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
    JSON.stringify(metadata) +
    '\r\n';
  const imageHeaderPart = `--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`;

  const encoder = new TextEncoder();
  const metadataBuffer = encoder.encode(metadataPart);
  const imageHeaderBuffer = encoder.encode(imageHeaderPart);
  const closeBuffer = encoder.encode(closeDelimiter);

  const fullPayload = new Uint8Array(
    metadataBuffer.length + imageHeaderBuffer.length + bytes.length + closeBuffer.length
  );
  fullPayload.set(metadataBuffer, 0);
  fullPayload.set(imageHeaderBuffer, metadataBuffer.length);
  fullPayload.set(bytes, metadataBuffer.length + imageHeaderBuffer.length);
  fullPayload.set(closeBuffer, metadataBuffer.length + imageHeaderBuffer.length + bytes.length);

  const uploadRes = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink,thumbnailLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: fullPayload,
    }
  );

  if (!uploadRes.ok) {
    await handleDriveHttpError(uploadRes, 'ไม่สามารถอัปโหลดรูปภาพไปยัง Google Drive ได้');
  }

  const result = await uploadRes.json();
  return {
    fileId: result.id,
    fileName: result.name || cleanFileName,
    webViewLink: result.webViewLink,
    thumbnailLink: result.thumbnailLink,
  };
};

/**
 * Performs an atomic Live Sync to Google Drive whenever user saves/edits/adds/deletes data:
 * 1. Resolves canonical Drive portfolio folder (configured folder or Land_Portfolio_Manager).
 * 2. If `mutatedPlot` is provided, creates/updates the plot subfolder `[แปลงที่ XX] Title`,
 *    uploads any new base64 images not yet in Drive, and upserts `ข้อมูลแปลง_XX.json`.
 * 3. Upserts `Land_Portfolio_Live_Sync.json` in place (PATCH if exists, POST if new).
 */
export const syncPortfolioUpdateToGoogleDrive = async (
  accessToken: string,
  params: {
    plots: LandPlot[];
    settings: PortfolioSettings;
    mutatedPlot?: LandPlot | null;
    actionLabel: string;
  }
): Promise<DrivePortfolioSyncResult> => {
  const { plots, settings, mutatedPlot, actionLabel } = params;
  const folderRes = await resolvePortfolioDriveFolder(accessToken, settings.googleDriveFolderUrl);
  const mainFolderId = folderRes?.folderId || null;
  const mainFolderLink = folderRes?.webViewLink;

  let plotFolderId: string | undefined;
  let plotFolderWebViewLink: string | undefined;
  let plotFileWebViewLink: string | undefined;
  let updatedMutatedPlot: LandPlot | undefined;

  if (mutatedPlot) {
    let targetPlotFolder: { folderId: string; webViewLink: string } | null = null;

    if (mutatedPlot.driveFolderId) {
      targetPlotFolder = {
        folderId: mutatedPlot.driveFolderId,
        webViewLink:
          mutatedPlot.driveFolderWebViewLink ||
          `https://drive.google.com/drive/folders/${mutatedPlot.driveFolderId}`,
      };
    }

    if (!targetPlotFolder) {
      targetPlotFolder = await ensureLandPlotDriveFolder(
        accessToken,
        mutatedPlot.orderNumber,
        mutatedPlot.title,
        'Land_Portfolio_Manager',
        mainFolderId
      );
    }

    if (targetPlotFolder) {
      plotFolderId = targetPlotFolder.folderId;
      plotFolderWebViewLink = targetPlotFolder.webViewLink;

      // Upload new inline base64 images to Drive folder if any
      let syncedImages: LandPlotImage[] | undefined = mutatedPlot.images;
      if (mutatedPlot.images && mutatedPlot.images.length > 0) {
        const nextImages: LandPlotImage[] = [];
        for (const img of mutatedPlot.images) {
          if (!img.driveFileId && img.url?.startsWith('data:')) {
            try {
              const upImg = await uploadPlotImageToDrive(
                accessToken,
                targetPlotFolder.folderId,
                img.url,
                img.title || `plot_${mutatedPlot.orderNumber}`
              );
              nextImages.push({
                ...img,
                driveFileId: upImg.fileId,
                driveWebViewLink: upImg.webViewLink,
                driveThumbnailLink: upImg.thumbnailLink,
              });
            } catch {
              nextImages.push(img);
            }
          } else {
            nextImages.push(img);
          }
        }
        syncedImages = nextImages;
      }

      const enrichedPlot: LandPlot = {
        ...mutatedPlot,
        driveFolderId: plotFolderId,
        driveFolderWebViewLink: plotFolderWebViewLink,
        images: syncedImages,
      };
      updatedMutatedPlot = enrichedPlot;

      const orderStr = String(enrichedPlot.orderNumber || 0).padStart(2, '0');
      const plotJsonFile = await upsertDriveJsonFile(accessToken, {
        folderId: plotFolderId,
        fileName: `ข้อมูลแปลง_${orderStr}.json`,
        data: {
          updatedAt: new Date().toISOString(),
          actionLabel,
          plot: sanitizePlotsForDriveSnapshot([enrichedPlot])[0],
        },
      });
      plotFileWebViewLink = plotJsonFile.webViewLink;
    }
  }

  const finalPlotsForDrive = updatedMutatedPlot
    ? plots.map((p) => (p.id === updatedMutatedPlot!.id ? updatedMutatedPlot! : p))
    : plots;

  const liveFileRes = await upsertDriveJsonFile(accessToken, {
    folderId: mainFolderId,
    fileName: 'Land_Portfolio_Live_Sync.json',
    data: {
      updatedAt: new Date().toISOString(),
      actionLabel,
      owner: settings.ownerName || 'อภิวัชร์',
      portfolioTitle: settings.portfolioTitle,
      plotsCount: finalPlotsForDrive.length,
      settings,
      plots: sanitizePlotsForDriveSnapshot(finalPlotsForDrive),
    },
  });

  return {
    folderId: mainFolderId,
    folderWebViewLink: mainFolderLink,
    liveFileId: liveFileRes.fileId,
    liveFileName: liveFileRes.fileName,
    liveFileWebViewLink: liveFileRes.webViewLink,
    liveFileAction: liveFileRes.action,
    plotFolderId,
    plotFolderWebViewLink,
    plotFileWebViewLink,
    updatedMutatedPlot,
    updatedAt: new Date().toLocaleTimeString('th-TH'),
  };
};

/**
 * Uploads a timestamped JSON backup snapshot file into Google Drive (in folder or Drive root)
 */
export const uploadJsonSnapshotToDrive = async (
  accessToken: string,
  folderId: string | null | undefined,
  plots: LandPlot[],
  settings: PortfolioSettings
): Promise<{ fileId: string; fileName: string; webViewLink?: string }> => {
  const fileName = `Land_Portfolio_Backup_${new Date().toISOString().slice(0, 10)}_${Date.now().toString().slice(-4)}.json`;
  const fileContent = JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      owner: settings.ownerName || 'อภิวัชร์',
      portfolioTitle: settings.portfolioTitle,
      plotsCount: plots.length,
      settings,
      plots: sanitizePlotsForDriveSnapshot(plots),
    },
    null,
    2
  );

  const metadata: { name: string; mimeType: string; parents?: string[] } = {
    name: fileName,
    mimeType: 'application/json',
  };

  if (folderId && folderId.trim()) {
    metadata.parents = [folderId.trim()];
  }

  const boundary = '-------314159265358979323846';
  const delimiter = `\r\n--${boundary}\r\n`;
  const closeDelimiter = `\r\n--${boundary}--`;

  const multipartRequestBody =
    delimiter +
    'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
    JSON.stringify(metadata) +
    delimiter +
    'Content-Type: application/json\r\n\r\n' +
    fileContent +
    closeDelimiter;

  const uploadRes = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: multipartRequestBody,
    }
  );

  if (!uploadRes.ok) {
    await handleDriveHttpError(uploadRes, 'ไม่สามารถอัปโหลดไฟล์สำรองไปยัง Google Drive ได้');
  }

  const result = await uploadRes.json();
  return {
    fileId: result.id,
    fileName: result.name || fileName,
    webViewLink: result.webViewLink || `https://drive.google.com/file/d/${result.id}/view`,
  };
};

/**
 * Lists backed up portfolio files inside the Google Drive folder or root
 */
export const listDriveFolderFiles = async (
  accessToken: string,
  folderId?: string | null
): Promise<DriveFileItem[]> => {
  try {
    const query =
      folderId && folderId.trim()
        ? encodeURIComponent(`'${escapeDriveQueryLiteral(folderId.trim())}' in parents and trashed = false`)
        : encodeURIComponent(`name contains 'Land_Portfolio_' and trashed = false`);
    const res = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name,mimeType,webViewLink,createdTime,modifiedTime,size)&orderBy=modifiedTime desc`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );

    if (!res.ok) {
      return [];
    }

    const data = await res.json();
    return data.files || [];
  } catch {
    return [];
  }
};
