import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer, request as httpRequest, Server } from 'node:http'
import test, { after, before } from 'node:test'
import express from 'express'
import { generateRouter } from './generate'

const generatedCases = [{
  id: 'TC-001',
  title: 'Verify password reset email',
  steps: ['Submit a valid email address'],
  expectedResult: 'A reset link is sent to the user.',
  category: 'Positive'
}]

let capturedPrompt = ''
let groqServer: Server
let apiServer: Server
let apiPort: number
const originalApiKey = process.env.groq_API_KEY
const originalApiBase = process.env.groq_API_BASE

before(async () => {
  groqServer = createServer((incomingRequest, response) => {
    const chunks: Buffer[] = []
    incomingRequest.on('data', chunk => chunks.push(Buffer.from(chunk)))
    incomingRequest.on('end', () => {
      const requestBody = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
        messages: Array<{ role: string; content: string }>
      }
      capturedPrompt = requestBody.messages.find(message => message.role === 'user')?.content || ''
      response.writeHead(200, { 'Content-Type': 'application/json' })
      response.end(JSON.stringify({
        model: 'test-model',
        choices: [{ message: { content: JSON.stringify({
          cases: generatedCases,
          promptTokens: 7,
          completionTokens: 3
        }) } }],
        usage: { prompt_tokens: 7, completion_tokens: 3 }
      }))
    })
  })
  groqServer.listen(0, '127.0.0.1')
  await once(groqServer, 'listening')
  const groqAddress = groqServer.address()
  if (!groqAddress || typeof groqAddress === 'string') {
    throw new Error('Could not determine mock Groq server address')
  }

  process.env.groq_API_KEY = 'integration-test-key'
  process.env.groq_API_BASE = `http://127.0.0.1:${groqAddress.port}`

  const app = express()
  app.use(express.json())
  app.use('/api/generate-tests', generateRouter)
  apiServer = app.listen(0, '127.0.0.1')
  await once(apiServer, 'listening')
  const apiAddress = apiServer.address()
  if (!apiAddress || typeof apiAddress === 'string') {
    throw new Error('Could not determine test API address')
  }
  apiPort = apiAddress.port
})

after(async () => {
  const closeServer = (server: Server) => new Promise<void>((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve())
  })
  if (apiServer) await closeServer(apiServer)
  if (groqServer) await closeServer(groqServer)

  if (originalApiKey === undefined) delete process.env.groq_API_KEY
  else process.env.groq_API_KEY = originalApiKey
  if (originalApiBase === undefined) delete process.env.groq_API_BASE
  else process.env.groq_API_BASE = originalApiBase
})

function postGenerateRequest(payload: Record<string, string>): Promise<{
  statusCode: number
  body: Record<string, unknown>
}> {
  return new Promise((resolve, reject) => {
    const outgoingRequest = httpRequest({
      hostname: '127.0.0.1',
      port: apiPort,
      path: '/api/generate-tests',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    }, response => {
      const chunks: Buffer[] = []
      response.on('data', chunk => chunks.push(Buffer.from(chunk)))
      response.on('end', () => {
        try {
          resolve({
            statusCode: response.statusCode || 0,
            body: JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>
          })
        } catch (error) {
          reject(error)
        }
      })
    })
    outgoingRequest.on('error', reject)
    outgoingRequest.end(JSON.stringify(payload))
  })
}

test('generation endpoint accepts a summary and forwards it to the prompt', async () => {
  capturedPrompt = ''
  const response = await postGenerateRequest({
    storyTitle: 'Reset password',
    summary: 'Recover access securely',
    acceptanceCriteria: 'A reset link is sent to the user.'
  })

  assert.equal(response.statusCode, 200)
  assert.deepEqual(response.body.cases, generatedCases)
  assert.match(capturedPrompt, /Summary:\nRecover access securely/)
})

test('generation endpoint preserves requests that omit summary', async () => {
  capturedPrompt = ''
  const response = await postGenerateRequest({
    storyTitle: 'Reset password',
    acceptanceCriteria: 'A reset link is sent to the user.',
    description: 'Users can recover account access.'
  })

  assert.equal(response.statusCode, 200)
  assert.deepEqual(response.body.cases, generatedCases)
  assert.ok(!capturedPrompt.includes('Summary:'))
  assert.ok(capturedPrompt.includes('Description:\nUsers can recover account access.'))
})
