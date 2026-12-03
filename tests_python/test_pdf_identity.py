import sys
import tempfile
import unittest
from pathlib import Path
from pypdf import PdfWriter
from pypdf.generic import ArrayObject, DecodedStreamObject, DictionaryObject, NameObject, NumberObject
import pymupdf

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from pdf_identity import verify_pdf
from read_document import extract_document


class PdfIdentityTest(unittest.TestCase):
    def create_pdf(self, target, title):
        path = target / "paper.pdf"
        writer = PdfWriter()
        writer.add_blank_page(width=600, height=800)
        writer.add_metadata({"/Title": title})
        with path.open("wb") as stream:
            writer.write(stream)
        return path

    def create_pdf_with_multiple_embedded_font_files(self, target):
        path = target / "font-descriptor.pdf"
        writer = PdfWriter()
        page = writer.add_blank_page(width=600, height=800)

        font_file = DecodedStreamObject()
        font_file.set_data(pymupdf.Font("helv").buffer)
        font_file3 = DecodedStreamObject()
        font_file3.set_data(pymupdf.Font("helv").buffer)
        font_file3[NameObject("/Subtype")] = NameObject("/Type1C")
        descriptor = DictionaryObject({
            NameObject("/Type"): NameObject("/FontDescriptor"),
            NameObject("/FontName"): NameObject("/AHMLYH+HelveticaNeue-Heavy"),
            NameObject("/Flags"): NumberObject(4),
            NameObject("/FontBBox"): ArrayObject([NumberObject(-50), NumberObject(-180), NumberObject(1000), NumberObject(720)]),
            NameObject("/Ascent"): NumberObject(720),
            NameObject("/Descent"): NumberObject(-180),
            NameObject("/CapHeight"): NumberObject(670),
            NameObject("/XHeight"): NumberObject(475),
            NameObject("/StemV"): NumberObject(50),
            NameObject("/FontFile"): writer._add_object(font_file),
            NameObject("/FontFile3"): writer._add_object(font_file3),
        })
        font = DictionaryObject({
            NameObject("/Type"): NameObject("/Font"),
            NameObject("/Subtype"): NameObject("/Type1"),
            NameObject("/BaseFont"): NameObject("/Helvetica"),
            NameObject("/Encoding"): NameObject("/WinAnsiEncoding"),
            NameObject("/FirstChar"): NumberObject(32),
            NameObject("/LastChar"): NumberObject(126),
            NameObject("/Widths"): ArrayObject([NumberObject(500) for _ in range(95)]),
            NameObject("/FontDescriptor"): writer._add_object(descriptor),
        })
        font_resource = writer._add_object(font)
        font_dictionary = writer._add_object(DictionaryObject({NameObject("/F1"): font_resource}))
        resources = writer._add_object(DictionaryObject({NameObject("/Font"): font_dictionary}))
        page[NameObject("/Resources")] = resources
        content = DecodedStreamObject()
        content.set_data(b"BT /F1 12 Tf 40 740 Td (Font descriptor test. DOI: 10.1234/abc) Tj ET")
        page[NameObject("/Contents")] = writer._add_object(content)
        writer.add_metadata({"/Title": "Font descriptor test"})
        with path.open("wb") as stream:
            writer.write(stream)
        return path

    def test_accepts_exact_metadata_title_without_visible_doi(self):
        with tempfile.TemporaryDirectory() as directory:
            target = Path(directory)
            pdf = self.create_pdf(target, "Clinical foundation models")
            result = verify_pdf(pdf, target, "10.1234/abc", "Clinical foundation models.")
            self.assertEqual(result, {"pages": 1, "identity": "title"})

    def test_rejects_another_paper_instead_of_accepting_any_readable_pdf(self):
        with tempfile.TemporaryDirectory() as directory:
            target = Path(directory)
            pdf = self.create_pdf(target, "Unrelated paper")
            with self.assertRaisesRegex(ValueError, "DOI/标题"):
                verify_pdf(pdf, target, "10.1234/abc", "Clinical foundation models")

    def test_requires_file_inside_paper_directory(self):
        with tempfile.TemporaryDirectory() as directory:
            target = Path(directory)
            pdf = self.create_pdf(target, "Clinical foundation models")
            with self.assertRaisesRegex(ValueError, "路径"):
                verify_pdf(pdf, target / "other", "10.1234/abc", "Clinical foundation models")

    def test_reads_pdf_with_multiple_embedded_font_files(self):
        with tempfile.TemporaryDirectory() as directory:
            target = Path(directory)
            pdf = self.create_pdf_with_multiple_embedded_font_files(target)
            parsed = extract_document(pdf, "10.1234/abc", "Font descriptor test")
            self.assertEqual(parsed["identity"], "doi")
            self.assertEqual(parsed["metadata"]["title"], "Font descriptor test")
            self.assertEqual(len(parsed["pages"]), 1)
            self.assertIn("DOI: 10.1234/abc", parsed["pages"][0]["text"])


if __name__ == "__main__":
    unittest.main()
