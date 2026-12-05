"""Fetch a Nature Portfolio PDF in a dedicated, institution-authorized Chrome profile."""
import base64
import re
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.parse import urljoin

from filelock import FileLock, Timeout as LockTimeout
from playwright.sync_api import Error as BrowserError, sync_playwright
from pdf_identity import verify_pdf

MAX_BYTES = 50 * 1024 * 1024
CHUNK = 512 * 1024
SOURCE = 'Nature 机构访问'


class AccessError(ValueError):
    """Safe to show in local download diagnostics."""


def nature_article(doi):
    match = re.fullmatch(r'10\.1038/([a-z0-9][a-z0-9._-]*)', doi, re.I)
    return 'https://www.nature.com/articles/' + match[1].lower() if match else None


# Read inside the first-party browser context. Bound the body even when the server
# ignores Range or omits Content-Length. Cookies never leave Chrome.
FETCH = """async ({url, start, end, etag, limit, total}) => {
  const headers = {};
  if (start !== null) headers.Range = 'bytes=' + start + '-' + end;
  if (etag) headers['If-Range'] = etag;
  const r = await fetch(url, {headers, credentials:'same-origin', redirect:'error',
                              signal:AbortSignal.timeout(90000)});
  const status = r.status, range = r.headers.get('content-range'), tag = r.headers.get('etag');
  if ((etag && (status !== 206 || tag !== etag || range !== 'bytes '+start+'-'+end+'/'+total)) ||
      (![200,206].includes(status)) || !(r.headers.get('content-type') || '').toLowerCase().startsWith('application/pdf')) {
    await r.body?.cancel(); return {status, error:'access'};
  }
  const cap = status === 206 ? end-start+1 : limit;
  const reader = r.body.getReader(), parts = [];
  let length = 0;
  for (;;) {
    const {value,done} = await reader.read();
    if (done) break;
    length += value.length;
    if (length > cap) { await reader.cancel(); return {status, error:'size'}; }
    parts.push(value);
  }
  const blob = new Blob(parts), file = new FileReader();
  const data = await new Promise((ok,fail) => {
    file.onload = () => ok(file.result.split(',')[1]);
    file.onerror = () => fail(file.error);
    file.readAsDataURL(blob);
  });
  return {status, range, tag, data};
}"""


def part_data(response):
    if response.get('error') == 'size':
        raise AccessError('PDF 响应超过允许的长度')
    if response.get('error'):
        raise AccessError('未取得 PDF，请检查机构订阅或在设置中重新登录')
    return base64.b64decode(response['data'], validate=True)


def save_pdf(page, url, target, doi, title):
    def params(start=None, end=None, etag=None, total=None):
        return dict(url=url, start=start, end=end, etag=etag, total=total, limit=MAX_BYTES)

    def get(start=None, end=None):
        return page.evaluate(FETCH, params(start, end))

    initial = get(0, 0)
    data = part_data(initial)
    temporary = None
    try:
        with NamedTemporaryFile(dir=target, prefix='.institution-', suffix='.part', delete=False) as output:
            temporary = Path(output.name)
            if initial['status'] == 200:
                output.write(data)
            else:
                match = re.fullmatch(r'bytes 0-0/(\d+)', initial.get('range') or '')
                if not match or len(data) != 1:
                    raise AccessError('出版社返回的 PDF 字节范围无效')
                size = int(match[1])
                if not 0 < size <= MAX_BYTES:
                    raise AccessError('PDF 大小超出 50 MB 限制')
                etag = initial.get('tag') or ''
                if etag.startswith('"') and etag.endswith('"'):
                    batch_fetch = 'requests => Promise.all(requests.map(' + FETCH + '))'
                    for offset in range(0, size, 2 * CHUNK):
                        batch = [params(start, min(start + CHUNK, size) - 1, etag, size)
                                 for start in range(offset, min(offset + 2 * CHUNK, size), CHUNK)]
                        responses = page.evaluate(batch_fetch, batch)
                        for request, response in zip(batch, responses, strict=True):
                            chunk = part_data(response)
                            if len(chunk) != request['end'] - request['start'] + 1:
                                raise AccessError('PDF 分段传输不完整，请重试')
                            output.write(chunk)
                else:
                    full = get()
                    if full['status'] != 200:
                        raise AccessError('出版社未提供完整 PDF 响应')
                    output.write(part_data(full))
                if output.tell() != size:
                    raise AccessError('PDF 传输不完整，请重试')
        with temporary.open('rb') as handle:
            handle.seek(max(0, temporary.stat().st_size - 1024))
            if not handle.read().rstrip().endswith(b'%%EOF'):
                raise AccessError('PDF 传输不完整，请重试')
        verified = verify_pdf(temporary, target, doi, title)
        temporary.replace(target / 'article.pdf')
        return dict(status='ready', file_name='article.pdf', source=SOURCE, **verified)
    finally:
        if temporary:
            temporary.unlink(missing_ok=True)


def profile_lock(profile, timeout=0):
    profile.mkdir(mode=0o700, parents=True, exist_ok=True)
    return FileLock(str(profile / '.paper-mail-session.lock'), timeout=timeout)


def download(request):
    doi = request['doi']
    article = nature_article(doi)
    if not article:
        raise AccessError('该文章不在支持的 Nature Portfolio 文章范围内')
    profile = Path(request['profile'])
    try:
        with profile_lock(profile, timeout=240), sync_playwright() as playwright:
            context = playwright.chromium.launch_persistent_context(str(profile), channel='chrome', headless=True)
            try:
                page = context.pages[0] if context.pages else context.new_page()
                page.goto(article, wait_until='commit', timeout=45000)
                link = page.locator('meta[name="citation_pdf_url"]').first
                pdf = urljoin(article, link.get_attribute('content', timeout=20000) or '')
                if pdf != article + '.pdf' or page.url.split('?')[0] != article:
                    raise AccessError('出版社未提供与该论文对应的 PDF 链接')
                return {**save_pdf(page, pdf, Path(request['output_dir']), doi, request['title']), 'source_url':article}
            finally:
                context.close()
    except LockTimeout:
        raise AccessError('机构会话正在使用，请关闭登录窗口或稍后重试') from None
    except BrowserError:
        raise AccessError('Chrome 无法完成机构下载，请检查网络、Chrome 安装及机构登录状态') from None
