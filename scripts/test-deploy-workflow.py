#!/usr/bin/env python3
"""Exercise the CI SSH step without contacting GitHub, SSH or Docker."""
import json
import os
import pathlib
import subprocess
import tempfile
import textwrap
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]


class DeployWorkflow(unittest.TestCase):
    def test_requires_the_server_side_forced_command(self):
        workflow = (ROOT / '.github/workflows/docker.yaml').read_text()
        step = workflow.split('      - name: Deploy exact image\n', 1)[1]
        shell = textwrap.dedent(step.split('        run: |\n', 1)[1])
        digest = 'sha256:' + 'a' * 64
        manifest = 'sha256:' + 'b' * 64
        config = 'sha256:' + 'c' * 64
        with tempfile.TemporaryDirectory() as d:
            path = pathlib.Path(d)
            stub = path / 'ssh'
            stub.write_text('''#!/usr/bin/env python3
import json, os, pathlib, subprocess, sys
payload = sys.stdin.read()
pathlib.Path(os.environ['CAPTURE']).write_text(json.dumps({'args': sys.argv[1:], 'stdin': payload}))
if os.environ['FORCED'] == '1':
    sys.exit(0)
sys.exit(subprocess.run(['bash','-c',sys.argv[-1]], input=payload, text=True, capture_output=True).returncode)
''')
            stub.chmod(0o700)
            env = dict(os.environ, PATH=str(path) + os.pathsep + os.environ['PATH'],
                       DEPLOY_USER='root', DEPLOY_HOST='example.invalid', IMAGE_DIGEST=digest,
                       MANIFEST_DIGEST=manifest, CONFIG_DIGEST=config, CAPTURE=str(path / 'capture.json'))
            for mode in ('1', '0'):
                with self.subTest(forced=mode):
                    result = subprocess.run(['bash', '-c', shell], env=dict(env, FORCED=mode),
                                            capture_output=True, timeout=10)
                    self.assertEqual(result.returncode == 0, mode == '1', result.stderr)
                    capture = json.loads((path / 'capture.json').read_text())
                    args = capture['args']
                    self.assertIn('StrictHostKeyChecking=yes', args)
                    self.assertIn('IdentitiesOnly=yes', args)
                    self.assertEqual(args[-2], 'root@example.invalid')
                    self.assertEqual(args[-1], f'bash -se -- {digest} {manifest} {config}')
                    self.assertNotIn('docker', capture['stdin'])
                    self.assertIn('exit 1', capture['stdin'])
            (path / 'capture.json').unlink()
            result = subprocess.run(['bash', '-c', shell], env=dict(env, FORCED='1', IMAGE_DIGEST='invalid'),
                                    capture_output=True, timeout=10)
            self.assertNotEqual(result.returncode, 0)
            self.assertFalse((path / 'capture.json').exists())


if __name__ == '__main__':
    unittest.main()
