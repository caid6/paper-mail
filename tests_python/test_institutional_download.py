import base64
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

from institutional_download import AccessError, nature_article, save_pdf
from download_bridge import download


class InstitutionalDownloadTest(unittest.TestCase):
    def test_publisher_urls_come_from_supported_dois(self):
        self.assertEqual(nature_article('10.1038/s1234-005'), 'https://www.nature.com/articles/s1234-005')
        self.assertIsNone(nature_article('10.1038/../login'))
        self.assertIsNone(nature_article('10.1016/test'))

    def test_incomplete_response_preserves_existing_pdf_and_removes_partial(self):
        page = Mock()
        page.evaluate.return_value = {'status':200,'data':base64.b64encode(b'%PDF-1.4 partial').decode()}
        with tempfile.TemporaryDirectory() as tmp:
            target = Path(tmp)
            (target / 'article.pdf').write_bytes(b'original')
            with self.assertRaises(AccessError):
                save_pdf(page, 'url', target, '10.1038/test', 'title')
            self.assertEqual(list(target.iterdir()), [target / 'article.pdf'])
            self.assertEqual((target / 'article.pdf').read_bytes(), b'original')

    def test_mixed_versions_are_rejected(self):
        page = Mock()
        page.evaluate.side_effect = [
            {'status':206,'data':'JQ==','range':'bytes 0-0/100','tag':'"v1"'},
            [{'status':200,'error':'access'}]
        ]
        with tempfile.TemporaryDirectory() as tmp, self.assertRaises(AccessError):
            save_pdf(page, 'url', Path(tmp), '10.1038/test', 'title')
        self.assertEqual(page.evaluate.call_args.args[1][0]['etag'], '"v1"')

    def test_profile_is_opt_in_and_public_downloads_take_priority(self):
        with (tempfile.TemporaryDirectory() as tmp,
              patch('download_bridge.openalex_candidates', return_value=[]),
              patch('download_bridge.retrieve', return_value=None) as public,
              patch('institutional_download.download', return_value={'status':'ready'}) as institution):
            req = dict(doi='10.1038/test', title='test', output_dir=tmp)
            self.assertEqual(download(req)['status'], 'needs_browser')
            institution.assert_not_called()
            req['profile'] = '/dedicated'
            self.assertEqual(download(req)['attempts'][-1]['source'], 'Nature 机构访问')
            institution.assert_called_once()
            public.return_value = {'status':'ready'}
            self.assertEqual(download(req)['source'], '出版社公开全文')
            institution.assert_called_once()
