import fs from "fs";
import { Readable } from "stream";

let savedToken = null;
let tokenExpiresAt = 0;

export function isDriveEnabled() {
  return Boolean(process.env.GOOGLE_REFRESH_TOKEN);
}

export async function getAccessToken() {
  if (savedToken && Date.now() < tokenExpiresAt) {
    return savedToken;
  }

  const body = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID,
    client_secret: process.env.GOOGLE_CLIENT_SECRET,
    refresh_token: process.env.GOOGLE_REFRESH_TOKEN,
    grant_type: "refresh_token",
  });

  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body,
  });

  if (!response.ok) {
    throw new Error("Could not get Google Drive access token (status " + response.status + ")");
  }

  const data = await response.json();
  savedToken = data.access_token;
  tokenExpiresAt = Date.now() + ((data.expires_in || 3600) - 60) * 1000;
  return savedToken;
}

// mimeType is the real type of the file (PDF, slides, Word, image...). Older callers without it get PDF
export async function uploadToDrive(filePath, fileName, mimeType) {
  const contentType = mimeType || "application/pdf";
  const token = await getAccessToken();
  const fileSize = fs.statSync(filePath).size;

  const startResponse = await fetch(
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable",
    {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json; charset=UTF-8",
        "X-Upload-Content-Type": contentType,
        "X-Upload-Content-Length": String(fileSize),
      },
      body: JSON.stringify({
        name: fileName,
        parents: [process.env.GOOGLE_DRIVE_FOLDER_ID],
      }),
    }
  );

  if (!startResponse.ok) {
    throw new Error("Could not start Google Drive upload (status " + startResponse.status + ")");
  }

  const uploadUrl = startResponse.headers.get("location");
  if (!uploadUrl) {
    throw new Error("Google Drive did not return an upload link");
  }

  const uploadResponse = await fetch(uploadUrl, {
    method: "PUT",
    headers: {
      "Content-Type": contentType,
      "Content-Length": String(fileSize),
    },
    body: fs.createReadStream(filePath),
    duplex: "half",
  });

  if (!uploadResponse.ok) {
    throw new Error("Could not upload file to Google Drive (status " + uploadResponse.status + ")");
  }

  const uploaded = await uploadResponse.json();
  return uploaded.id;
}

// Sends the Drive file with its real type and, when given, a download name with the real extension
export async function sendDriveFile(fileId, res, mimeType, downloadName) {
  const token = await getAccessToken();

  const driveResponse = await fetch(
    "https://www.googleapis.com/drive/v3/files/" + encodeURIComponent(fileId) + "?alt=media",
    { headers: { Authorization: "Bearer " + token } }
  );

  if (driveResponse.status === 404) {
    return res.status(404).json({ error: "File not found" });
  }

  if (!driveResponse.ok) {
    throw new Error("Could not download file from Google Drive (status " + driveResponse.status + ")");
  }

  res.setHeader("Content-Type", mimeType || "application/pdf");
  if (downloadName) {
    res.setHeader("Content-Disposition", "inline; filename=\"" + downloadName.replace(/["\\]/g, "_") + "\"");
  }
  Readable.fromWeb(driveResponse.body).pipe(res);
}

export async function deleteDriveFile(fileId) {
  const token = await getAccessToken();

  const response = await fetch(
    "https://www.googleapis.com/drive/v3/files/" + encodeURIComponent(fileId),
    {
      method: "DELETE",
      headers: { Authorization: "Bearer " + token },
    }
  );

  // If the file is already gone from Drive, that is fine
  if (!response.ok && response.status !== 404) {
    throw new Error("Could not delete file from Google Drive (status " + response.status + ")");
  }
}