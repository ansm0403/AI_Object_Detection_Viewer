"""Read a remote zip through HTTP range requests: list it, and pull single members.

The whole archive (437 MB) is never stored: the disk has about 2 GB free.
Usage:
  python -I zip_remote.py list
  python -I zip_remote.py text <member> [max_bytes]      print a small member
  python -I zip_remote.py save <member> <out_path>       store one member, decompressed
  python -I zip_remote.py find <member> <tokens_file>    which of the tokens occur in a member (in memory)
"""
import io
import sys
import urllib.request
import zipfile

URL = 'https://www.nuscenes.org/data/detection-megvii.zip'
UA = {'User-Agent': 'python-urllib'}


class RangeFile(io.RawIOBase):
    """A read-only, seekable file whose bytes come from HTTP range requests (with a block cache)."""

    BLOCK = 4 * 1024 * 1024

    def __init__(self, url):
        self.url = url
        req = urllib.request.Request(url, method='HEAD', headers=UA)
        with urllib.request.urlopen(req, timeout=60) as r:
            self.size = int(r.headers['Content-Length'])
        self.pos = 0
        self.cache = {}
        self.fetched = 0

    def seekable(self):
        return True

    def readable(self):
        return True

    def tell(self):
        return self.pos

    def seek(self, offset, whence=0):
        if whence == 0:
            self.pos = offset
        elif whence == 1:
            self.pos += offset
        else:
            self.pos = self.size + offset
        return self.pos

    def _block(self, index):
        if index not in self.cache:
            start = index * self.BLOCK
            end = min(start + self.BLOCK, self.size) - 1
            req = urllib.request.Request(self.url, headers={**UA, 'Range': f'bytes={start}-{end}'})
            with urllib.request.urlopen(req, timeout=120) as r:
                assert r.status == 206, f'server ignored the range request (status {r.status})'
                data = r.read()
            self.fetched += len(data)
            if len(self.cache) > 6:
                self.cache.pop(next(iter(self.cache)))
            self.cache[index] = data
        return self.cache[index]

    def read(self, n=-1):
        if n < 0:
            n = self.size - self.pos
        out = bytearray()
        while n > 0 and self.pos < self.size:
            index, offset = divmod(self.pos, self.BLOCK)
            chunk = self._block(index)[offset:offset + n]
            if not chunk:
                break
            out += chunk
            self.pos += len(chunk)
            n -= len(chunk)
        return bytes(out)

    def readinto(self, b):
        data = self.read(len(b))
        b[:len(data)] = data
        return len(data)


def main():
    cmd = sys.argv[1]
    remote = RangeFile(URL)
    archive = zipfile.ZipFile(io.BufferedReader(remote, buffer_size=1024 * 1024))
    if cmd == 'list':
        print(f'archive: {remote.size:,} bytes')
        for info in archive.infolist():
            print(f'{info.file_size:>13,}  {info.compress_size:>13,}  {info.date_time[0]}-{info.date_time[1]:02}-{info.date_time[2]:02}  {info.filename}')
    elif cmd == 'text':
        limit = int(sys.argv[3]) if len(sys.argv) > 3 else 4000
        with archive.open(sys.argv[2]) as f:
            sys.stdout.write(f.read(limit).decode('utf-8', 'replace'))
    elif cmd == 'save':
        written = 0
        with archive.open(sys.argv[2]) as f, open(sys.argv[3], 'wb') as out:
            while True:
                chunk = f.read(8 * 1024 * 1024)
                if not chunk:
                    break
                out.write(chunk)
                written += len(chunk)
        print(f'saved {written:,} bytes to {sys.argv[3]}')
    elif cmd == 'find':
        tokens = [line.split()[0] for line in open(sys.argv[3], encoding='utf-8') if line.strip()]
        with archive.open(sys.argv[2]) as f:
            data = f.read()
        found = [t for t in tokens if (b'"' + t.encode() + b'"') in data]
        print(f'{sys.argv[2]}: {len(data):,} bytes decompressed; {len(found)} of {len(tokens)} tokens occur')
        for line in open(sys.argv[3], encoding='utf-8'):
            parts = line.split()
            if parts and parts[0] not in found:
                pass
        missing = [t for t in tokens if t not in found]
        print('missing (first 5):', missing[:5])
    print(f'[downloaded over the network: {remote.fetched:,} bytes]', file=sys.stderr)


main()
