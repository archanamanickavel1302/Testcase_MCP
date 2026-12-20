import assert from 'node:assert/strict'
import test from 'node:test'
import { buildPrompt } from './prompt'
import { GenerateRequestSchema } from './schemas'

const existingRequest = {
  storyTitle: 'Reset password',
  acceptanceCriteria: 'A reset link is sent to the user.',
  description: 'Users can recover account access.',
  additionalInfo: 'Email delivery is asynchronous.'
}

test('buildPrompt includes a non-empty Summary section after the title', () => {
  const prompt = buildPrompt({ ...existingRequest, summary: 'Recover access securely' })

  assert.match(prompt, /Story Title: Reset password\n\nSummary:\nRecover access securely/)
  assert.ok(prompt.indexOf('Summary:') < prompt.indexOf('Acceptance Criteria:'))
})

test('buildPrompt omits empty summaries and keeps existing prompt sections', () => {
  const prompt = buildPrompt({ ...existingRequest, summary: '   ' })

  assert.ok(!prompt.includes('Summary:'))
  assert.ok(prompt.includes('Story Title: Reset password'))
  assert.ok(prompt.includes('Acceptance Criteria:\nA reset link is sent to the user.'))
  assert.ok(prompt.includes('Description:\nUsers can recover account access.'))
  assert.ok(prompt.includes('Additional Information:\nEmail delivery is asynchronous.'))
})

test('request validation accepts summary and legacy requests without it', () => {
  assert.equal(GenerateRequestSchema.safeParse({ ...existingRequest, summary: 'Reset flow' }).success, true)
  assert.equal(GenerateRequestSchema.safeParse(existingRequest).success, true)
  assert.equal(GenerateRequestSchema.safeParse({ ...existingRequest, summary: 42 }).success, false)
})

test('request validation still requires title and acceptance criteria', () => {
  assert.equal(GenerateRequestSchema.safeParse({ ...existingRequest, storyTitle: '' }).success, false)
  assert.equal(GenerateRequestSchema.safeParse({ ...existingRequest, acceptanceCriteria: '' }).success, false)
})
