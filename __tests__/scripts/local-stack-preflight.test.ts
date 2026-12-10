/**
 * @jest-environment node
 */
// #3846: preflight локального стека отказывает, когда порт бэкенда занят
// опубликованным docker-контейнером, API не 200 или есть неприменённые миграции.
import fs from 'node:fs'
import path from 'node:path'

import { makeTempDir, removeDir } from './cli-test-utils'

const {
  classifyPortOwner,
  djangoErrorSummary,
  inspectLocalStack,
  parseListenerCommands,
  unappliedMigrations,
} = require('../../scripts/local-stack-preflight-lib')

type Spawned = { status: number; stdout: string; stderr?: string }

const fakeSpawn = (answers: Record<string, Spawned>) => (command: string, args: string[]) => {
  const key = Object.keys(answers).find((prefix) => `${command} ${args.join(' ')}`.startsWith(prefix))
  return key ? answers[key] : { status: 1, stdout: '', stderr: `unexpected ${command}` }
}

describe('local stack preflight (#3846)', () => {
  it('names the docker container that publishes the backend port', () => {
    expect(parseListenerCommands('p82992\ncssh\n')).toEqual(['ssh'])
    expect(classifyPortOwner(['ssh'], ['metravel-app-1'])).toMatchObject({ ok: false, code: 'PORT_DOCKER_CONTAINER' })
    expect(classifyPortOwner(['ssh'], [])).toMatchObject({ ok: false, code: 'PORT_DOCKER_CONTAINER' })
    expect(classifyPortOwner([], [])).toMatchObject({ ok: false, code: 'PORT_FREE' })
    expect(classifyPortOwner(['Python'], [])).toEqual({ ok: true })
  })

  it('reads unapplied migrations and the Django error reason', () => {
    const plan = '[X]  travels.0069_previous\n[ ]  travels.0070_traveladdress_place_description\n'
    expect(unappliedMigrations(plan)).toEqual(['travels.0070_traveladdress_place_description'])
    expect(djangoErrorSummary('<pre class="exception_value">FIELD_ENCRYPTION_KEY environment variable must be set</pre>'))
      .toBe('FIELD_ENCRYPTION_KEY environment variable must be set')
  })

  it('fails with all three reasons on the stack seen at the s35 acceptance', async () => {
    const spawn = fakeSpawn({
      'lsof ': { status: 0, stdout: 'p82992\ncssh\n' },
      'docker ps': { status: 0, stdout: 'metravel-app-1\n' },
      'bash -c': { status: 0, stdout: '[ ]  travels.0070_traveladdress_place_description\n' },
      'git -C /backend rev-parse --short HEAD': { status: 0, stdout: 'aaa1111\n' },
      'git -C /backend rev-parse --short origin/master': { status: 0, stdout: 'aaa1111\n' },
    })
    const fetch = async () => ({ status: 500, text: async () => '<pre class="exception_value">boom</pre>' })
    const result = await inspectLocalStack({ apiUrl: 'http://127.0.0.1:8010', backendDir: '/backend', spawn, fetch })
    expect(result.errors.map((error: { code: string }) => error.code)).toEqual([
      'PORT_DOCKER_CONTAINER',
      'API_NOT_200',
      'MIGRATIONS_UNAPPLIED',
    ])
  })

  it('passes a host runserver with a migrated database', async () => {
    const spawn = fakeSpawn({
      'lsof ': { status: 0, stdout: 'p1\ncPython\n' },
      'docker ps': { status: 0, stdout: '' },
      'bash -c': { status: 0, stdout: '[X]  travels.0070_traveladdress_place_description\n' },
      'git -C /backend rev-parse --short HEAD': { status: 0, stdout: 'aaa1111\n' },
      'git -C /backend rev-parse --short origin/master': { status: 0, stdout: 'aaa1111\n' },
    })
    const fetch = async () => ({ status: 200, text: async () => '{}' })
    const result = await inspectLocalStack({ apiUrl: 'http://127.0.0.1:8010', backendDir: '/backend', spawn, fetch })
    expect(result.errors).toEqual([])
  })

  it('checks the .env lines of the local stack on the default port', async () => {
    const dir = makeTempDir('preflight-env-')
    const envPath = path.join(dir, '.env')
    const spawn = fakeSpawn({
      'lsof ': { status: 0, stdout: 'p1\ncPython\n' },
      'docker ps': { status: 0, stdout: '' },
      'bash -c': { status: 0, stdout: '' },
      'git -C /backend rev-parse --short HEAD': { status: 0, stdout: 'aaa1111\n' },
      'git -C /backend rev-parse --short origin/master': { status: 0, stdout: 'aaa1111\n' },
    })
    const fetch = async () => ({ status: 200, text: async () => '{}' })
    const codes = async (env: string) => {
      fs.writeFileSync(envPath, env)
      const result = await inspectLocalStack({ backendDir: '/backend', envPath, spawn, fetch })
      return result.errors.map((error: { code: string }) => error.code)
    }
    try {
      expect(await codes('EXPO_PUBLIC_API_URL=http://localhost:8000\nEXPO_PUBLIC_IS_LOCAL_API=false\n')).toEqual([])
      expect(await codes('EXPO_PUBLIC_API_URL=http://127.0.0.1:8096\nEXPO_PUBLIC_IS_LOCAL_API=true\n'))
        .toEqual(['ENV_API_URL', 'ENV_IS_LOCAL_API'])
      // #3857: след прерванной e2e-подмены — флаг e2e-режима в общем .env.
      expect(await codes('EXPO_PUBLIC_API_URL=http://localhost:8000\nEXPO_PUBLIC_IS_LOCAL_API=false\nEXPO_PUBLIC_E2E=true\n'))
        .toEqual(['ENV_E2E'])
      expect(await codes('EXPO_PUBLIC_API_URL=http://localhost:8000\nEXPO_PUBLIC_IS_LOCAL_API=false\nEXPO_PUBLIC_E2E=false\n')).toEqual([])
    } finally {
      removeDir(dir)
    }
  })
})
