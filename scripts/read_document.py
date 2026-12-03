"""Validate this paper's PDF and extract every page for grounded reading."""
import json
import sys
from pathlib import Path
import pymupdf
from pdf_identity import validate_pdf_path, verify_document


def extract_document(file: Path, doi: str, title: str, verify_identity: bool = True) -> dict:
    resolved = validate_pdf_path(file, file.parent)
    with pymupdf.open(resolved) as document:
        if document.page_count > 1000:
            raise ValueError("PDF 超过 1000 页，请上传论文正文文件")
        checked = verify_document(document, doi, title) if verify_identity else {
            "pages": document.page_count,
            "identity": "unverified",
        }
        if not document.page_count:
            raise ValueError("PDF 没有可读页面")
        pages = [
            {"page": page_number, "text": page.get_text("text") or ""}
            for page_number, page in enumerate(document, start=1)
        ]
        metadata = document.metadata or {}
        return {
            **checked,
            "pages": pages,
            "metadata": {
                "title": str(metadata.get("title") or "").strip(),
                "author": str(metadata.get("author") or "").strip(),
                "subject": str(metadata.get("subject") or "").strip(),
            },
        }


if __name__ == "__main__":
    try:
        request = json.load(sys.stdin)
        result = extract_document(
            Path(request["file"]),
            request.get("doi", ""),
            request.get("title", ""),
            bool(request.get("verify_identity", True)),
        )
        print(json.dumps({"ok": True, **result}, ensure_ascii=False))
    except Exception as error:
        print(json.dumps({"ok": False, "error": str(error)}, ensure_ascii=False))
