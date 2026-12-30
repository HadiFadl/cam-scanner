from unittest.mock import patch

import pytest
from PIL import Image

from cam_scanner.web.storage import Problem
from cam_scanner.web.vision_review import recommend

DIGEST = "a" * 64
BOUNDARIES = [{"points": [[0.1, 0.1], [0.9, 0.1], [0.9, 0.9], [0.1, 0.9]]}]


@pytest.mark.parametrize(
    ("response", "expected"), [('{"candidate":1}', 0), ('{"candidate":0}', None)]
)
def test_model_can_only_select_an_existing_outline(tmp_path, response, expected):
    preview = tmp_path / "original.png"
    Image.new("RGB", (80, 100), "white").save(preview)
    with patch(
        "cam_scanner.web.vision_review.request",
        side_effect=[
            {"models": [{"digest": DIGEST, "name": "local-model"}]},
            {"response": response},
        ],
    ) as request:
        assert recommend(preview, BOUNDARIES, DIGEST) == expected
    payload = request.call_args.args[1]
    assert payload["format"]["properties"]["candidate"]["enum"] == [0, 1]
    assert len(payload["images"]) == 1


def test_cloud_backed_model_is_rejected_before_reading_document(tmp_path):
    with patch(
        "cam_scanner.web.vision_review.request",
        return_value={
            "models": [
                {"name": "model", "digest": DIGEST, "remote_host": "example.com"}
            ]
        },
    ) as request:
        with pytest.raises(Problem, match="missing"):
            recommend(tmp_path / "missing.png", BOUNDARIES, DIGEST)
        request.assert_called_once_with("/api/tags")


@pytest.mark.parametrize(
    "response", ['{"candidate":true}', '{"candidate":2}', '{"points":[]}']
)
def test_untrusted_result_is_rejected(tmp_path, response):
    preview = tmp_path / "original.png"
    Image.new("RGB", (80, 100), "white").save(preview)
    with (
        patch(
            "cam_scanner.web.vision_review.request",
            side_effect=[
                {"models": [{"digest": DIGEST, "name": "local-model"}]},
                {"response": response},
            ],
        ),
        pytest.raises(Problem, match="invalid suggestion"),
    ):
        recommend(preview, BOUNDARIES, DIGEST)
