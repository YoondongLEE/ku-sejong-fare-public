"""Offline tests with generated data only."""
import json
import time
import unittest
from unittest.mock import Mock, patch
from services.worker import service


class VisionTests(unittest.TestCase):
    @patch('services.worker.service.vision_call')
    def test_only_reserved_indexes(self, read):
        body = {'lease': 'lease'}
        for grant in [{}, {'indexes': [0,0]}, {'indexes': [-1]}, {'indexes': [2]}]:
            service.second_read(Mock(return_value=grant), body, [b'a',b'b'], time.monotonic())
        read.assert_not_called()
        read.return_value = [{'text': 'ok'}]
        service.second_read(Mock(return_value={'indexes':[1]}), body, [b'a',b'b'], time.monotonic())
        read.assert_called_once_with([b'b'])
        self.assertEqual(body['secondary'], read.return_value)

    @patch('services.worker.service.vision_call', side_effect=TimeoutError)
    def test_no_retry(self, read):
        body = {'lease':'lease'}
        service.second_read(Mock(return_value={'indexes':[0]}), body, [b'a'], time.monotonic())
        self.assertNotIn('secondary', body)
        read.assert_called_once()
        reply = Mock()
        service.check_vision(reply, 'probe')
        reply.assert_called_once_with({'probeResult':'error', 'token':'probe', 'stop':True})

    @patch('services.worker.service.fetch')
    def test_words_and_scores(self, fetch):
        words = [{'confidence':0.95,'symbols':[{'text':x} for x in word]} for word in ('학적','정보','재학')]
        words[1]['symbols'][-1]['property']={'detectedBreak':{'type':'LINE_BREAK'}}
        page = {'blocks':[{'paragraphs':[{'words':words}]}]}
        reply = {'fullTextAnnotation':{'pages':[page]}}
        fetch.side_effect = [b'{"access_token":"fake"}', json.dumps({'responses':[reply]}).encode()]
        result, = service.vision_call([b'image'])
        self.assertEqual(result,dict(text='학적 정보\n재학', scores=[95]*3,confidence=95))
        requests = json.loads(fetch.call_args.args[0].data)['requests']
        self.assertEqual(len(requests),1)
        self.assertEqual(requests[0]['features'],[{'type':'DOCUMENT_TEXT_DETECTION'}])
