const fs = require('fs')
const path = require('path')
const {
  CI_SMOKE_WORKFLOW_ARTIFACT_NAMES,
  CI_SMOKE_WORKFLOW_STEP_IDS,
  CI_SMOKE_WORKFLOW_ARTIFACT_OUTPUT_REFS,
  CI_SMOKE_WORKFLOW_ARTIFACT_PATHS,
  CI_SMOKE_WORKFLOW_SUMMARY_SETTING_CONTRACTS,
  findMissingContractEntries,
} = require('@/scripts/ci-smoke-workflow-contract')

const {
  DEFAULT_E2E_JSON_REPORT,
  E2E_JSON_REPORT_ENV,
  getFastReportPath,
  listRunnerReportPaths,
  resolveJsonReportPath,
} = require('@/scripts/lib/e2eReportPaths')

const workflowPath = path.resolve(__dirname, '..', '..', '.github', 'workflows', 'ci-smoke.yml')

describe('ci-smoke workflow artifact-name contract', () => {
  it('keeps incident and quality artifact names stable', () => {
    const workflow = fs.readFileSync(workflowPath, 'utf8')

    for (const artifactName of CI_SMOKE_WORKFLOW_ARTIFACT_NAMES) {
      expect(workflow).toContain(`name: ${artifactName}`)
    }

    for (const artifactPath of CI_SMOKE_WORKFLOW_ARTIFACT_PATHS) {
      expect(workflow).toContain(artifactPath)
    }
  })

  describe('e2e JSON reports (#3852)', () => {
    const repoRoot = path.resolve(path.dirname(workflowPath), '../..')
    const uploadPattern = (workflow: string) =>
      workflow.match(/name: e2e-results\n\s+path: (\S+)\n\s+if-no-files-found: warn/)?.[1]
    // upload-artifact понимает `*` внутри сегмента пути: достаточно для имён раннера.
    const globCovers = (pattern: string, file: string) =>
      new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*')}$`).test(file)
    const uncovered = (pattern: string | undefined) =>
      listRunnerReportPaths(3).filter((file) => !pattern || !globCovers(pattern, file))

    it('uploads every report name the runner can produce', () => {
      const workflow = fs.readFileSync(workflowPath, 'utf8')
      const pattern = uploadPattern(workflow)
      expect(pattern).toBeDefined()
      expect(uncovered(pattern)).toEqual([])
      // Раннер без шардов тоже укладывается в шаблон.
      expect(globCovers(pattern as string, getFastReportPath(1, 1))).toBe(true)
    })

    it('rejects an upload pattern that covers only the default report (negative case)', () => {
      const workflow = fs.readFileSync(workflowPath, 'utf8')
      const broken = workflow.replace('path: test-results/e2e-results*.json', `path: ${DEFAULT_E2E_JSON_REPORT}`)
      expect(broken).not.toBe(workflow)
      expect(uncovered(uploadPattern(broken))).toEqual(listRunnerReportPaths(3))
    })

    it('gives each pass and shard its own file', () => {
      const names = listRunnerReportPaths(3)
      expect(new Set(names).size).toBe(names.length)
      expect(names).toEqual([
        'test-results/e2e-results-fast-shard-1-of-3.json',
        'test-results/e2e-results-fast-shard-2-of-3.json',
        'test-results/e2e-results-fast-shard-3-of-3.json',
        'test-results/e2e-results-perf.json',
      ])
      expect(getFastReportPath(1, 1)).toBe('test-results/e2e-results-fast.json')
    })

    it('wires the runner and the Playwright config through the shared helper', () => {
      const runner = fs.readFileSync(path.join(repoRoot, 'scripts/e2e-run.js'), 'utf8')
      expect(runner).toContain("require('./lib/e2eReportPaths')")
      expect(runner).toContain('getFastReportPath(shardIndex, shardCount)')
      expect(runner).toContain('getPerfReportPath()')
      const config = fs.readFileSync(path.join(repoRoot, 'playwright.config.ts'), 'utf8')
      expect(config).toContain("['json', { outputFile: resolveJsonReportPath() }]")
      expect(resolveJsonReportPath({})).toBe('test-results/e2e-results.json')
      expect(resolveJsonReportPath({ [E2E_JSON_REPORT_ENV]: 'test-results/e2e-results-perf.json' })).toBe(
        'test-results/e2e-results-perf.json',
      )
    })
  })

  it('keeps critical upload step ids and artifact output references stable', () => {
    const workflow = fs.readFileSync(workflowPath, 'utf8')

    for (const stepId of CI_SMOKE_WORKFLOW_STEP_IDS) {
      expect(workflow).toContain(`id: ${stepId}`)
    }

    for (const outputRef of CI_SMOKE_WORKFLOW_ARTIFACT_OUTPUT_REFS) {
      expect(workflow).toContain(outputRef)
    }
  })

  it('keeps summary max-items workflow settings stable', () => {
    const workflow = fs.readFileSync(workflowPath, 'utf8')
    for (const setting of CI_SMOKE_WORKFLOW_SUMMARY_SETTING_CONTRACTS) {
      expect(workflow).toContain(setting)
    }
  })

  it('detects missing entries on broken workflow fixture', () => {
    const workflow = fs.readFileSync(workflowPath, 'utf8')
    const brokenWorkflow = workflow
      .replace('name: ci-incident-payload-validation', 'name: incident-validation-missing-contract')
      .replace('id: quality_summary_upload', 'id: quality_summary_changed')
      .replace(
        'steps.validator_contracts_summary_validation_upload.outputs.artifact-id',
        'steps.validator_contracts_summary_validation_upload.outputs.other-output'
      )
      .replace('--max-items "$CI_WORKFLOW_CONTRACT_SUMMARY_MAX_ITEMS"', '--max-items "$OTHER_SETTING"')

    const missing = findMissingContractEntries(brokenWorkflow)
    expect(missing.missingArtifactNames).toContain('ci-incident-payload-validation')
    expect(missing.missingStepIds).toContain('quality_summary_upload')
    expect(missing.missingOutputRefs).toContain(
      'steps.validator_contracts_summary_validation_upload.outputs.artifact-id'
    )
    expect(missing.missingSummarySettings).toContain('--max-items "$CI_WORKFLOW_CONTRACT_SUMMARY_MAX_ITEMS"')
  })

  it('returns empty missing lists for current workflow', () => {
    const workflow = fs.readFileSync(workflowPath, 'utf8')
    const missing = findMissingContractEntries(workflow)

    expect(missing.missingArtifactNames).toEqual([])
    expect(missing.missingArtifactPaths).toEqual([])
    expect(missing.missingStepIds).toEqual([])
    expect(missing.missingOutputRefs).toEqual([])
    expect(missing.missingSummarySettings).toEqual([])
  })
})
