"""Start-up warm-up of the Live sign model (quality sweep 2026-12-21, task 20)."""
import sys
import unittest
from unittest.mock import patch

from app import main
from app.core.config import settings


class ModelWarmupTests(unittest.TestCase):
    def test_served_process_loads_the_live_model_in_the_background(self):
        with patch.dict(sys.modules, {'uvicorn': object()}), \
             patch.object(settings, 'warmup_model', 'lab-joint-v3-all'), \
             patch('app.recognition.get_diagnostic_recognizer') as load:
            thread = main.start_model_warmup()
            self.assertIsNotNone(thread)
            thread.join(timeout=5)
        load.assert_called_once_with('lab-joint-v3-all')

    def test_empty_setting_turns_it_off(self):
        with patch.dict(sys.modules, {'uvicorn': object()}), patch.object(settings, 'warmup_model', ''), \
             patch('app.recognition.get_diagnostic_recognizer') as load:
            self.assertIsNone(main.start_model_warmup())
        load.assert_not_called()

    def test_not_served_by_uvicorn_does_nothing(self):
        with patch.dict(sys.modules), patch('app.recognition.get_diagnostic_recognizer') as load:
            sys.modules.pop('uvicorn', None)  # patch.dict puts it back afterwards
            self.assertIsNone(main.start_model_warmup())
        load.assert_not_called()

    def test_a_failed_load_is_logged_not_raised(self):
        with patch('app.recognition.get_diagnostic_recognizer', side_effect=FileNotFoundError('no dataset')), \
             self.assertLogs('signsync', level='ERROR') as logs:
            main._warm_up_sign_model('lab-joint-v3-all')
        self.assertIn('warm-up failed', logs.output[0])


if __name__ == '__main__':
    unittest.main()
