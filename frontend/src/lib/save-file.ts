/** Hands a file to the browser as a download. */
export function saveFile(file: Blob, name: string) {
  const address = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = address;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  // Some browsers start the download a moment later.
  setTimeout(() => URL.revokeObjectURL(address), 60_000);
}
