"""Synthetic in-memory name line checks, no customer documents."""
import io
import unittest
from unittest.mock import patch
from PIL import Image, ImageDraw
from worker.service import portal_layout, graduation_page, name_crops, read_jpeg, recognize, spaced_label


class NameRows(unittest.TestCase):
    @patch("worker.service.recognize")
    def test_gallery_and_receipt_rows(self, ocr):
        data = b'\xff\xd8\xff'
        text = "서울 - 세종\n운행 완료\n결제총액 15,000원"
        good = dict(text=text, confidence=91)
        ocr.return_value = good
        self.assertEqual(read_jpeg(data), good)
        ocr.assert_called_once_with(data, 6)
        weak = dict(text=text, confidence=86)
        sparse = dict(text=text.replace('-', '→'), confidence=90)
        ocr.side_effect = [weak, sparse]
        self.assertEqual(read_jpeg(data), sparse)
        ocr.assert_called_with(data, 11)
        for changed in (text + " 환불", text + " 취소", text.replace("15,", "16,"),
                        text.replace("15,", "-15,"), text.replace("완료", "예정"),
                        text + " 08:59"):
            ocr.side_effect = [dict(text=changed, confidence=86), sparse]
            self.assertLess(read_jpeg(data)['confidence'], 88)

    def setUp(self):
        self.page = Image.new("L", (800, 920), 255)
        draw = ImageDraw.Draw(self.page)
        for x in (100, 175, 330, 391, 503, 590):
            draw.rectangle((x, 120, x+28, 150), fill=0)

    @patch("worker.service.recognize")
    def test_grade_and_status_must_be_in_the_same_column(self, ocr):
        ocr.return_value = dict(text='2016123456', scores=[96], confidence=96)
        rows = [
            ('김가상', 40, 35, 100, 55, 94),
            ('2016123456', 40, 145, 195, 165, 93),
            ('1학년', 50, 190, 105, 210, 94),
            ('재학', 135, 190, 180, 210, 93),
            ('학과/전공', 240, 50, 330, 70, 96),
            ('과정', 640, 50, 680, 70, 96),
            ('2026123456', 640, 150, 795, 170, 96),
        ]
        result = portal_layout(self.page, rows)
        self.assertTrue(result['desktop'])
        self.assertEqual(result['original']['text'], '2016123456')
        self.assertEqual(ocr.call_args_list[0].kwargs, {'lang': 'eng'})
        self.assertIsNone(portal_layout(self.page, rows + [rows[1]]))
        self.assertIsNone(portal_layout(self.page, rows[:3]+rows[4:]))
        self.assertIsNone(portal_layout(self.page, rows[:5]))
        rows[4] = ('학과/전공', 10, 260, 100, 280, 95)
        self.assertFalse(portal_layout(self.page, rows)['desktop'])

    def test_all_strokes_and_no_ambiguous_rows(self):
        anchor = (100, 120, 204, 151)
        self.assertEqual(list(name_crops(self.page, [])), [])
        self.assertEqual(list(name_crops(self.page, [anchor,(100,210,204,241)])), [])
        for kind, png in name_crops(self.page, [anchor]):
            with Image.open(io.BytesIO(png)) as im:
                columns = [v < 80 for v in im.crop((0,46,im.width,47)).tobytes()]
                groups = sum(b and not a for a,b in zip(columns,columns[1:]))
                self.assertEqual(groups, 6 if kind == 'row' else 4)
        self.assertEqual(len(list(name_crops(self.page, [anchor]))),2)

    def test_black_viewer_edge_does_not_become_part_of_the_name(self):
        anchor = (100, 120, 204, 151)
        draw = ImageDraw.Draw(self.page)
        draw.rectangle((500,0,799,919),fill=255)
        plain = dict(name_crops(self.page, [anchor]))
        self.assertIn("word", plain)
        draw.rectangle((720,0,799,919),fill=0)
        self.assertEqual(dict(name_crops(self.page, [anchor])), plain)
        draw.rectangle((530,120,555,150),fill=0)
        self.assertNotEqual(dict(name_crops(self.page, [anchor])), plain)

    @patch("worker.service.recognize")
    def test_spaced_label_requires_explicit_high_confidence(self, ocr):
        for text,score,found in [('소 속',95,False),('성 명',87,False),('성 명',94,True)]:
            ocr.return_value = dict(text=text,confidence=score)
            self.assertEqual(bool(spaced_label(self.page)), found)
        draw = ImageDraw.Draw(self.page)
        for x in (100, 175, 330, 391, 450):
            draw.rectangle((x, 120, x+28, 150), fill=0)
        draw.rectangle((500,0,799,919),fill=255)
        crops = dict(name_crops(self.page, [(100,120,204,151)]))
        self.assertEqual(set(crops), {'row','value','word','normal'})

    @patch("worker.service.subprocess.run")
    def test_only_use_complete_label_boxes(self, run):
        header = "level\tblock_num\tpar_num\tline_num\tleft\ttop\twidth\theight\tconf\ttext\n"
        for value,expected in [('성명',[(10,12,80,45)]),('성명김',[]),('담당자',[])]:
            run.return_value.stdout = (header+'5\t1\t1\t1\t10\t12\t70\t33\t95\t'+value+'\n').encode()
            boxes = []
            reading = recognize(b'',scored=True,anchors=boxes)
            self.assertEqual(boxes,expected)
            self.assertEqual(set(reading),{'text','confidence','scores'})

    def test_keep_ambiguous_or_invalid_first_passes(self):
        for warning in ('졸업예정', '재학증명서', '발급취소', '성명김가상이름박가상'):
            self.assertFalse(graduation_page(['졸업증명서', warning]))
        self.assertFalse(graduation_page(['학적정보', '기본정보']))

    @patch("worker.service.recognize")
    def test_graduation_preserves_gray_strokes_at_two_scales(self, ocr):
        page = self.page.copy()
        ImageDraw.Draw(page).rectangle((330, 120, 358, 150), fill=210)
        buf = io.BytesIO()
        page.save(buf, format='JPEG', quality=95)
        passes = []

        def scan(data, mode=3, scored=False, anchors=None, lang='kor', layout=None):
            if mode in (6, 11):
                with Image.open(io.BytesIO(data)) as image:
                    scale = image.width // page.width
                    passes.append((mode, scale, image.getpixel((340*scale, 130*scale))))
            if mode == 6:
                anchors.append((200, 240, 408, 302))
            return dict(text='졸 업 증 명 서', confidence=93, scores=[93]*5)

        ocr.side_effect = scan
        result = read_jpeg(buf.getvalue(), True)
        self.assertEqual(len(result['variants']), 2)
        self.assertEqual([(mode, scale) for mode, scale, _ in passes[-2:]], [(6, 2), (11, 1)])
        self.assertTrue(all(abs(value-210) <= 2 for _, _, value in passes[-2:]))
        self.assertIn('row', result['focus'])


if __name__ == '__main__':
    unittest.main()
