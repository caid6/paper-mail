"""Verify PDF structure and exact paper identity without fuzzy matching."""
import unicodedata
from pathlib import Path
import pymupdf

pymupdf.TOOLS.mupdf_display_errors(False)
pymupdf.TOOLS.mupdf_display_warnings(False)


def normalized_text(value: str) -> str:
    return " ".join(unicodedata.normalize("NFKC", value).casefold().split())


def validate_pdf_path(pdf: Path, target: Path) -> Path:
    resolved = pdf.resolve()
    if resolved.parent != target.resolve() or resolved.read_bytes()[:5] != b"%PDF-":
        raise ValueError("文件路径或 PDF 文件头无效")
    return resolved


def verify_document(document: pymupdf.Document, doi: str, title: str) -> dict:
    if not document.page_count:
        raise ValueError("PDF 没有可读页面")
    first_pages = "\n".join(page.get_text("text") or "" for page in list(document)[:3])
    metadata = document.metadata or {}
    metadata_title = str(metadata.get("title") or "")
    metadata_text = "\n".join(str(value) for value in metadata.values() if value)
    identity_text = normalized_text(first_pages + "\n" + metadata_text)
    exact_doi = "".join(unicodedata.normalize("NFKC", doi).casefold().split())
    exact_title = normalized_text(title).rstrip(".")
    if exact_doi and exact_doi in "".join(identity_text.split()):
        return {"pages": document.page_count, "identity": "doi"}
    if exact_title and (
        exact_title == normalized_text(metadata_title).rstrip(".")
        or exact_title in normalized_text(first_pages)
    ):
        return {"pages": document.page_count, "identity": "title"}
    raise ValueError("PDF 前三页或元数据未能明确匹配本篇 DOI/标题")


def verify_pdf(pdf: Path, target: Path, doi: str, title: str) -> dict:
    resolved = validate_pdf_path(pdf, target)
    with pymupdf.open(resolved) as document:
        return verify_document(document, doi, title)
