"""Synthetic in-memory name line checks, no customer documents."""
import io
import subprocess
import unittest
from unittest.mock import patch
from PIL import Image, ImageDraw, ImageOps
from services.worker.recognition.engine import (
    enhanced, graduation_page, name_crops, page_polarity, recognize, spaced_label,
)
from services.worker.recognition.portal import (
    confirmed_native_profile, include_native_heading, portal_layout,
)
from services.worker.recognition.mobile import mobile_profile_retry, mobile_column_retry
from services.worker.recognition.certificates import read_jpeg


class NameRows(unittest.TestCase):
    @patch('services.worker.recognition.engine.recognize')
    def test_status_cell_requires_both_models_and_the_grade_line(self, ocr):
        def word(text, score=96):
            return dict(text=text, confidence=score, scores=[score])

        profile = dict(desktop=False, grade='3학년', name=word('김가상'),
                       original=word('20231234567', 30), digits=word('2023123456'),
                       status=word('유학'))
        retry = dict(profile, status=word('으학'))

        def check(first=profile, second=retry, page='3 학 년 휴학', extra=()):
            rows = [('20231234567', 340, 150, 495, 170, 30),
                    ('3학년', 350, 190, 405, 210, 94),
                    (second['status']['text'], 435, 190, 480, 210, 95), *extra]
            return confirmed_native_profile(first, second, self.page, rows, (page, ''))

        for label in ('휴학', '재학', '수료', '졸업유예', '초과학기', '학사학위취득유예'):
            ocr.side_effect = [word(label), word(label, 90)]
            result = check(page='3 학년 ' + label)
            self.assertEqual(result['status'], word(label, 90))
            self.assertEqual(result['digits'], profile['digits'])
        self.assertEqual(profile['status']['text'], '유학')
        for bad in (word('휴학', 87), word('재학'), word('휴학예정'), word('졸업')):
            ocr.side_effect = [word('휴학'), bad]
            self.assertIsNone(check())
        ocr.side_effect = None
        ocr.return_value = word('휴학')
        for invalid in ('휴학', '3학년 휴학예정', '4학년 휴학', '3학년 졸업', '3학년 재학'):
            self.assertIsNone(check(page=invalid))
        for change in (dict(name=word('김가영')), dict(grade='2학년'),
                       dict(digits=word('2023123455')), dict(original=word('2023123455')),
                       dict(desktop=True)):
            self.assertIsNone(check(second=dict(retry, **change)))
        for label in ('자퇴', '졸업', '제적', '미재학', '휴학예정', '재학'):
            self.assertIsNone(check(first=dict(profile, status=word(label))))
            self.assertIsNone(check(second=dict(retry, status=word(label))))
        self.assertIsNone(check(extra=[('제적', 435, 190, 480, 210, 93)]))

    def test_native_heading_preserves_warning_and_token_scores(self):
        primary = dict(text='학 적 정보\n석사과정', scores=[70, 80, 90, 99])
        native = dict(text='학사 행정\n학적 정보\n기본정보\n김가상',
                      scores=[92, 93, 94, 95, 90, 91])
        include_native_heading(primary, native)
        self.assertEqual(primary['scores'], [92, 93, 94, 95, 70, 80, 90, 99])
        self.assertEqual(primary['text'], '학사 행정\n학적 정보\n학 적 정보\n석사과정')
        for invalid in ('학적정보', '학사행정\n기본정보\n학적정보',
                        '학사행정\n2023123456\n학적정보'):
            unchanged = primary.copy()
            include_native_heading(unchanged, dict(native, text=invalid))
            self.assertEqual(unchanged, primary)

    @patch("services.worker.recognition.certificates.read_certificate")
    def test_monitor_noise_and_timeout_retry(self, read):
        def jpeg(page):
            buf = io.BytesIO()
            page.save(buf, format="JPEG", quality=95)
            return buf.getvalue()

        flat = Image.new("L", (800, 360), 200)
        clean = jpeg(flat)
        noise = flat.copy()
        draw = ImageDraw.Draw(noise)
        for x in range(0, noise.width, 3):
            draw.line((x, 0, x, noise.height), fill=80)
        striped = jpeg(noise)
        read_jpeg(striped, True)
        filtered = read.call_args.args[0]
        self.assertNotEqual(filtered, striped)
        with Image.open(io.BytesIO(filtered)) as page:
            self.assertEqual(page.size, noise.size)
            low, high = page.convert("L").getextrema()
            self.assertLess(high - low, 100)

        read.reset_mock()
        read_jpeg(clean, True)
        read.assert_called_once_with(clean)
        read.reset_mock()
        timeout = subprocess.TimeoutExpired("tesseract", 10)
        read.side_effect = [timeout, {"text": "retry"}]
        self.assertEqual(read_jpeg(clean, True)["text"], "retry")
        self.assertEqual(read.call_count, 2)
        self.assertNotEqual(read.call_args.args[0], clean)

        for page, count in [(clean, 2), (striped, 1), (jpeg(self.page), 1)]:
            read.reset_mock()
            read.side_effect = timeout
            with self.assertRaises(subprocess.TimeoutExpired):
                read_jpeg(page, True)
            self.assertEqual(read.call_count, count)

    def test_secondary_ocr_inverts_dark_background_only(self):
        light = self.page
        dark = ImageOps.invert(light)
        self.assertIs(page_polarity(light), light)
        self.assertEqual(page_polarity(dark).tobytes(), light.tobytes())
        masked = light.copy()
        draw = ImageDraw.Draw(masked)
        draw.rectangle((0, 0, 799, 100), fill=30)
        draw.rectangle((40, 210, 310, 480), fill=0)
        self.assertIs(page_polarity(masked), masked)
        framed = Image.new("L", light.size, 255)
        ImageDraw.Draw(framed).rectangle((85, 0, 715, 919), fill=30)
        self.assertIs(page_polarity(framed), framed)
        buf = io.BytesIO()
        dark.save(buf, format="JPEG")
        gray, native = enhanced(buf.getvalue())
        self.assertEqual(native.size, dark.size)
        self.assertGreater(gray.getpixel((0, 0)), 220)
        self.assertLess(native.getpixel((110, 130)), 35)
        self.assertEqual(dark.getpixel((0, 0)), 0)

    @patch("services.worker.recognition.engine.recognize")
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

    @patch("services.worker.recognition.engine.recognize")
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
        rows[4] = ('악과/전공', 10, 260, 100, 280, 40)
        self.assertIsNone(portal_layout(self.page, rows))
        self.assertFalse(portal_layout(self.page, rows, clipped=True)['desktop'])
        self.assertIsNone(portal_layout(self.page, rows + [rows[4]], clipped=True))
        self.assertIsNone(portal_layout(self.page, rows[:3]+rows[4:], clipped=True))

    @patch("services.worker.recognition.engine.recognize")
    def test_current_enrollment_with_future_military_leave(self, ocr):
        ocr.return_value = dict(text='2016123456', confidence=95, scores=[95])
        rows = [
            ('김가상', 340, 60, 414, 84, 93),
            ('2016123456', 340, 150, 495, 170, 89),
            ('1학년', 350, 190, 405, 210, 94),
            ('학과/전공', 10, 260, 100, 280, 95),
        ]
        first = ('재학(군입대휴학', 435, 174, 590, 198, 96)
        tail = ('예정)', 436, 204, 489, 228, 91)
        result = portal_layout(self.page, rows+[tail, first])
        self.assertEqual(result['status'], dict(text='재학', confidence=91, scores=[91]))
        single = ('재학（군입대휴학예정）', 435, 190, 620, 210, 92)
        self.assertEqual(portal_layout(self.page, rows+[single])['status']['text'], '재학')
        for extra in ([first], [tail], [first, tail, tail],
                      [first, ('예정)', 490, 204, 540, 228, 95)],
                      [first, ('예정)', 435, 270, 490, 294, 95)],
                      [first, tail, ('제적', 450, 190, 490, 210, 99)],
                      [('재학(제적예정)', *single[1:])]):
            self.assertIsNone(portal_layout(self.page, rows+extra))

    @patch("services.worker.recognition.engine.recognize")
    def test_mobile_column_requires_complete_name_and_bound_number(self, ocr):
        page = Image.new('L', (800, 1200), 255)
        draw = ImageDraw.Draw(page)
        draw.rectangle((20, 70, 290, 360), fill=0)
        draw.rectangle((340, 100, 415, 126), fill=0)
        draw.rectangle((450, 100, 471, 126), fill=0)
        rows = [
            ('2016123456', 340, 220, 495, 240, 89),
            ('1학년', 350, 270, 405, 290, 94),
            ('재학', 435, 270, 480, 290, 96),
        ]
        text = 'KUPID 학적정보\n기본정보\n김가상_여\n2016123456\n1학년 재학\n개인정보변경\n학과/전공\n경영학부\n과정\n학사과정'
        pages = (text, text.replace('2016123456', '20161?23456'))
        def answer(value, score=92):
            return dict(text=value, confidence=score, scores=[score])
        good = [answer('김가상'), answer('김가상'), answer('2016123456')]
        ocr.side_effect = good
        result = mobile_column_retry(page, rows, pages)
        self.assertEqual(result['name']['text'], '김가상')
        self.assertEqual(result['digits']['text'], '2016123456')
        self.assertEqual([call.kwargs.get('lang') for call in ocr.call_args_list],
                         ['kor', 'kor_best', 'eng'])
        for index, value in [(0, answer('김가상희')), (1, answer('김가순')),
                             (0, answer('김가상', 87)), (2, answer('2016123457')),
                             (2, answer('2016123456', 87))]:
            changed = good.copy()
            changed[index] = value
            ocr.side_effect = changed
            self.assertIsNone(mobile_column_retry(page, rows, pages))
        for before, after in [('김가상', '김가순'), ('김가상', '김가상희'),
                              ('2016123456', '2016123457'), ('재학', '제적'),
                              ('학사과정', '석사과정'), ('기본정보', '기본정보기본정보')]:
            changed = text.replace(before, after)
            self.assertIsNone(mobile_column_retry(page, rows, (text, changed)))
        self.assertIsNone(mobile_column_retry(page, rows+[rows[0]], pages))
        self.assertIsNone(mobile_column_retry(page, rows, pages[1:]*2))
        self.assertIsNone(mobile_column_retry(Image.new('L', page.size, 255), rows, pages))

        # An adjacent glyph is not part of the name. Check both full-page
        # readings against both isolated reads, including a hidden marker.
        for suffix in ('_어', '', '여', '_!', '_남'):
            ocr.side_effect = good
            changed = text.replace('_여', suffix)
            result = mobile_column_retry(page, rows, (changed, pages[1]))
            self.assertEqual(result['name']['text'], '김가상')
        for wrong in ('김가순_어', '김가상희_어', '김가_어'):
            changed = text.replace('김가상_여', wrong)
            self.assertIsNone(mobile_column_retry(page, rows, (changed, text)))
        ocr.side_effect = good
        hidden = text.replace('_여', '')
        other = hidden.replace('김가상', '김가상희')
        self.assertIsNone(mobile_column_retry(page, rows, (other, other)))

        # One damaged heading is harmless only if the full program agrees.
        noisy = text.replace('학과/', '악과/')
        ocr.side_effect = good
        self.assertIsNotNone(mobile_column_retry(page, rows, (noisy, text)))
        self.assertIsNone(mobile_column_retry(page, rows, (noisy, noisy)))
        self.assertIsNone(mobile_column_retry(page, rows, (noisy.replace('경영', '경제'), text)))

        weak = [(rows[0][0], *rows[0][1:5], 74), *rows[1:]]
        column = answer('2016123456\n1학년 재학')
        column['scores'] = [91, 92, 96]
        for layout, readings in ((weak, pages), (rows, (text, pages[1].replace('학년', '악년')))):
            ocr.side_effect = [*good, column]
            self.assertIsNotNone(mobile_column_retry(page, layout, readings))
            for changed in (dict(column, text='2016123457\n1학년 재학'),
                            dict(column, text='2016123456\n1학년 제적'),
                            dict(column, text='2016123456\n2학년 재학'),
                            dict(column, scores=[87, 92, 96])):
                ocr.side_effect = [*good, changed]
                self.assertIsNone(mobile_column_retry(page, layout, readings))

    @patch("services.worker.recognition.engine.recognize")
    def test_mobile_number_with_spurious_punctuation_requires_independent_reads(self, ocr):
        rows = [
            ('김가상', 340, 60, 414, 84, 93),
            ('20161234?56', 340, 150, 495, 170, 89),
            ('3학년', 350, 190, 405, 210, 94),
            ('재학', 435, 190, 480, 210, 96),
            ('학과/전공', 10, 260, 100, 280, 95),
        ]
        text = 'KUPID 학적정보\n김가상 남\n2016123456\n3학년 재학\n개인정보변경\n학과/전공'
        pages = (text, text.replace('남', ''))
        ocr.return_value = dict(text='2016123456', scores=[96], confidence=96)
        profile = portal_layout(self.page, rows, pages=pages)
        self.assertEqual(profile['original']['text'], '20161234?56')
        self.assertEqual(profile['digits']['text'], '2016123456')
        self.assertEqual(profile['status']['text'], '재학')
        self.assertIsNone(portal_layout(self.page, rows))
        self.assertIsNone(portal_layout(self.page, rows+[rows[1]], pages=pages))
        for other in ('2016123457', '2016123456 2016123457', '20161234567',
                      '학과/전공\n계좌번호 2016123456', ''):
            changed = text.replace('2016123456', other)
            for pair in ((changed, text), (text, changed)):
                self.assertIsNone(portal_layout(self.page, rows, pages=pair))
        for token in ('20161234?57', '20161234?6', '20161234??56', '20161234O56'):
            changed = rows.copy()
            changed[1] = (token, *rows[1][1:])
            self.assertIsNone(portal_layout(self.page, changed, pages=pages))
        for number, score in [('2016123457', 96), ('2016123456', 87)]:
            ocr.return_value = dict(text=number, scores=[score], confidence=score)
            self.assertIsNone(portal_layout(self.page, rows, pages=pages))

    @patch("services.worker.recognition.engine.recognize")
    def test_mobile_retry_separates_merged_gender_without_guessing(self, ocr):
        rows = [
            ('김가상_여', 340, 60, 460, 84, 62),
            ('2016123456', 340, 150, 495, 170, 86),
            ('3학년', 350, 190, 405, 210, 94),
            ('휴학', 435, 190, 480, 210, 96),
            ('학과/전공', 10, 260, 100, 280, 95),
        ]
        text = '기본정보\n김가상_여\n2016123456\n3학년 휴학'
        self.assertIsNone(portal_layout(self.page, rows))
        def scan(data, mode, scored, lang='kor', layout=None):
            if layout is not None:
                layout.extend([('김가상', 340, 60, 414, 84, 93), *rows[1:]])
                return {}
            value = '2016123456' if lang == 'eng' else '김가상'
            return dict(text=value, scores=[93], confidence=93)
        ocr.side_effect = scan
        result = mobile_profile_retry(self.page, rows, text)
        self.assertEqual(result['name']['text'], '김가상')
        self.assertEqual(result['status']['text'], '휴학')
        for before, after in [('김가상','김가람'), ('김가상','김가상희'),
                              ('2016123456','2016123457'), ('기본정보','기본정보기본정보')]:
            self.assertIsNone(mobile_profile_retry(self.page, rows, text.replace(before, after)))
        for index, value in [(1,'2016123457'), (2,'2학년'), (3,'졸업')]:
            changed = rows.copy()
            changed[index] = (value, *rows[index][1:])
            self.assertIsNone(mobile_profile_retry(self.page, changed, text))
        self.assertIsNone(mobile_profile_retry(self.page, rows + [rows[1]], text))
        with patch('services.worker.recognition.mobile.portal_layout', return_value=result):
            for pair in ('nameCell', 'nameWide'):
                result[pair][1]['text'] = '김가람'
            self.assertIsNone(mobile_profile_retry(self.page, rows, text))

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

    @patch("services.worker.recognition.engine.recognize")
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

    @patch("services.worker.recognition.engine.subprocess.run")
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

    @patch("services.worker.recognition.engine.recognize")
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
