// The ways out of the game: the share sheet of the phone, the clipboard and a download.

/** Closing the share sheet is not an error. */
const closed = (e: unknown) => (e as Error).name === 'AbortError';

/** Shares a link, or else copies it. If neither works, it has to be shown. */
export async function sendLink(url: string, text: string): Promise<'sent' | 'copied' | 'failed'> {
  try {
    if (navigator.share) {
      await navigator.share({ title: 'GlideBeat', text, url });
      return 'sent';
    }
  } catch (e) {
    if (closed(e)) return 'sent';
  }
  return navigator.clipboard ? navigator.clipboard.writeText(url).then(() => 'copied' as const, () => 'failed' as const) : 'failed';
}

export const canSend = (file: File) => !!navigator.canShare?.({ files: [file] });

/** Call it straight from a tap: browsers don't allow it any later. False if it went wrong. */
export const sendFile = (file: File) => navigator.share({ files: [file] }).then(() => true, closed);

export function download(url: string, name: string) {
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
}
