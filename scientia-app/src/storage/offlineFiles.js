import { Capacitor } from "@capacitor/core";
import { Filesystem, Directory } from "@capacitor/filesystem";

const isPhone = Capacitor.isNativePlatform();

function getSavedIds() {
  const saved = localStorage.getItem("scientia-saved-files");
  return saved ? JSON.parse(saved) : [];
}

function setSavedIds(ids) {
  localStorage.setItem("scientia-saved-files", JSON.stringify(ids));
}

export function isSaved(id) {
  return getSavedIds().includes(Number(id));
}

export async function saveFile(id, blob) {
  if (isPhone) {
    const base64 = await blobToBase64(blob);
    await Filesystem.writeFile({
      path: "papers/" + id + ".pdf",
      data: base64,
      directory: Directory.Data,
      recursive: true,
    });
  } else {
    await idbPut(id, blob);
  }

  const ids = getSavedIds();
  if (!ids.includes(Number(id))) {
    ids.push(Number(id));
    setSavedIds(ids);
  }
}

export async function getFile(id) {
  if (!isSaved(id)) return null;

  try {
    if (isPhone) {
      const result = await Filesystem.readFile({
        path: "papers/" + id + ".pdf",
        directory: Directory.Data,
      });
      return base64ToBlob(result.data);
    }
    return await idbGet(id);
  } catch (error) {
    console.log("Could not read the saved file", error);
    return null;
  }
}

export async function deleteFile(id) {
  try {
    if (isPhone) {
      await Filesystem.deleteFile({ path: "papers/" + id + ".pdf", directory: Directory.Data });
    } else {
      await idbDelete(id);
    }
  } catch (error) {
    console.log("Could not delete the file", error);
  }
  setSavedIds(getSavedIds().filter((savedId) => savedId !== Number(id)));
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result.split(",")[1]);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

function base64ToBlob(base64) {
  const bytes = atob(base64);
  const numbers = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) {
    numbers[i] = bytes.charCodeAt(i);
  }
  return new Blob([numbers], { type: "application/pdf" });
}

function openIdb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("scientia-files", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("files");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function idbPut(id, blob) {
  const db = await openIdb();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction("files", "readwrite");
    transaction.objectStore("files").put(blob, Number(id));
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
  });
}

async function idbGet(id) {
  const db = await openIdb();
  return new Promise((resolve, reject) => {
    const request = db.transaction("files").objectStore("files").get(Number(id));
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error);
  });
}

async function idbDelete(id) {
  const db = await openIdb();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction("files", "readwrite");
    transaction.objectStore("files").delete(Number(id));
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
  });
}
