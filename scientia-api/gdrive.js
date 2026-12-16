import fs from "fs";
import { Readable } from "stream";

// Small helper for saving and reading PDFs in Google Drive.
// It only uses Node's built-in fetch and fs, so no extra packages are needed.

let savedToken = null;
let tokenExpiresAt = 0;

export function isDriveEnabled() {
  return Boolean(process.env.GOOGLE_REFRESH_TOKEN);
}

// Gets a fresh access token using the refresh token.
// The token is reused until it is close to expiring (about 1 hour).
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

// Uploads a PDF from disk to the Google Drive folder using a resumable upload.
// The file is streamed from disk, so big PDFs do not fill up memory.
// Returns the new Google Drive file id.
export async function uploadToDrive(filePath, fileName) {
  const token = await getAccessToken();
  const fileSize = fs.statSync(filePath).size;

  // Step 1: start the resumable upload and get the upload link
  const startResponse = await fetch(
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable",
    {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json; charset=UTF-8",
        "X-Upload-Content-Type": "application/pdf",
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

  // Step 2: send the file itself to the upload link
  const uploadResponse = await fetch(uploadUrl, {
    method: "PUT",
    headers: {
      "Content-Type": "application/pdf",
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

// Downloads a PDF from Google Drive and sends it to the browser as a stream.
export async function sendDriveFile(fileId, res) {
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

  res.setHeader("Content-Type", "application/pdf");
  Readable.fromWeb(driveResponse.body).pipe(res);
}

// Deletes a file from Google Drive (used for cleaning up test files).
export async function deleteDriveFile(fileId) {
  const token = await getAccessToken();

  const response = await fetch(
    "https://www.googleapis.com/drive/v3/files/" + encodeURIComponent(fileId),
    {
      method: "DELETE",
      headers: { Authorization: "Bearer " + token },
    }
  );

  if (!response.ok) {
    throw new Error("Could not delete file from Google Drive (status " + response.status + ")");
  }
}
