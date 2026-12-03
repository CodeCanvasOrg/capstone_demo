const http = require('http')
const zlib = require('zlib')

// A valid solid-navy PNG, built here so the fixture needs no binary file. Synthetic only.
function syntheticPng(width, height) {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    return c >>> 0
  })
  const crc = (buf) => {
    let c = 0xffffffff
    for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8)
    return (c ^ 0xffffffff) >>> 0
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data])
    const out = Buffer.alloc(body.length + 8)
    out.writeUInt32BE(data.length, 0)
    body.copy(out, 4)
    out.writeUInt32BE(crc(body), body.length + 4)
    return out
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header.set([8, 2, 0, 0, 0], 8)
  const row = Buffer.concat([
    Buffer.from([0]),
    Buffer.from(Array.from({ length: width }, () => [0x14, 0x21, 0x3d]).flat()),
  ])
  const raw = Buffer.concat(Array.from({ length: height }, () => row))
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}
// The fixture validates only the client paths exercised by this repository.
// All content is synthetic; it is never a case-study quality assertion.
http
  .createServer((req, res) => {
    const send = (status, body) => {
      res.writeHead(status, { 'content-type': 'application/json' })
      res.end(JSON.stringify(body))
    }
    if (req.method !== 'POST') return send(501, { error: { message: 'Endpoint not modeled' } })
    const body = req.body ?? {}
    if (!body.model) return send(400, { error: { message: 'model is required' } })
    if (req.url === '/api/v1/embeddings') {
      if (body.input === undefined) return send(400, { error: { message: 'input is required' } })
      const inputs = Array.isArray(body.input) ? body.input : [body.input]
      const dimensions = body.dimensions ?? 1024
      return send(200, {
        object: 'list',
        model: body.model,
        data: inputs.map((_, index) => ({
          object: 'embedding',
          index,
          embedding: Array.from({ length: dimensions }, (_, i) => (i === 0 ? 1 : 0)),
        })),
        usage: { prompt_tokens: 10, total_tokens: 10 },
      })
    }
    if (
      req.url === '/api/v1/chat/completions' &&
      Array.isArray(body.modalities) &&
      body.modalities.includes('image')
    ) {
      // Image output (docs/image-generation-research.md): one synthetic picture in message.images.
      if (!Array.isArray(body.messages) || !body.messages.length)
        return send(400, { error: { message: 'messages are required' } })
      const png = syntheticPng(24, 32)
      return send(200, {
        id: 'synthetic-image',
        model: body.model,
        choices: [
          {
            index: 0,
            finish_reason: 'stop',
            message: {
              role: 'assistant',
              content: null,
              images: [
                {
                  type: 'image_url',
                  image_url: { url: `data:image/png;base64,${png.toString('base64')}` },
                },
              ],
            },
          },
        ],
        usage: { prompt_tokens: 10, completion_tokens: 1120, total_tokens: 1130, cost: 0 },
      })
    }
    if (req.url === '/api/v1/chat/completions') {
      const name = body.tools?.[0]?.function?.name
      if (!Array.isArray(body.messages) || !name)
        return send(400, { error: { message: 'messages and structured function are required' } })
      let generated
      if (name === 'generate_document_title') generated = { title: 'Synthetic generated title' }
      if (name === 'contextualize_chunks') {
        const raw = body.messages
          .map((message) => (typeof message.content === 'string' ? message.content : ''))
          .findLast((text) => text.startsWith('{'))
        generated = {
          contexts: JSON.parse(raw).chunks.map((chunk) => ({
            chunkId: chunk.id,
            context: 'Synthetic context for transport verification only.',
          })),
        }
      }
      const lastJson = () =>
        JSON.parse(
          body.messages
            .flatMap((message) =>
              typeof message.content === 'string'
                ? [message.content]
                : (message.content ?? [])
                    .filter((part) => part.type === 'text')
                    .map((part) => part.text)
            )
            .find((text) => text.startsWith('{')) ?? '{}'
        )
      // Portfolio pipeline (docs/portfolio-template-plan.md): synthetic plan, entry and cover.
      if (name === 'plan_portfolio') {
        const entry = (n) => ({
          title: `Synthetic entry ${n}`,
          category: 'Synthetic category',
          purpose: `Synthetic purpose ${n}, for transport verification only.`,
          questions: [`Synthetic question ${n}a?`, `Synthetic question ${n}b?`],
          keyTerms: [],
          wantsImages: false,
          continuation: false,
        })
        generated = {
          title: 'Synthetic portfolio for transport verification',
          eyebrow: 'Synthetic portfolio',
          thesis: 'Synthetic thesis for transport verification only.',
          audience: 'Synthetic audience',
          entries: [entry(1), entry(2)],
          coverageGaps: [],
        }
      }
      if (name === 'write_case_study_brief') {
        const input = lastJson()
        const ids = [...String(input.sources ?? '').matchAll(/Source chunk ID: ([^;]+);/g)].map(
          (m) => m[1]
        )
        generated = {
          title: input.entry?.title ?? 'Synthetic entry',
          category: input.entry?.category ?? 'Synthetic category',
          headline: 'Synthetic headline for transport verification',
          subhead: 'Synthetic subhead for transport verification only.',
          results: [],
          challenge: {
            text: 'Synthetic challenge text for transport verification only.',
            chunks: ids.slice(0, 1),
          },
          solution: {
            text: 'Synthetic solution text for transport verification only.',
            chunks: ids.slice(0, 1),
          },
          steps: ['First', 'Second', 'Third'].map((title) => ({
            title: `${title} synthetic step`,
            body: 'Synthetic step text.',
            chunks: ids.slice(0, 1),
          })),
          capabilities: [],
          footnotes: [],
          illustration: {
            subject: 'Synthetic scene',
            scene: 'A generic person works at a desk with a laptop and a notebook.',
            objects: ['desk', 'laptop', 'notebook'],
          },
          summary: 'Synthetic summary.',
          reviewer_notes: ['Synthetic output: not a quality assertion.'],
        }
      }
      // The synthetic planner asks for no continuation page; a continuation call reports that the evidence is not there.
      if (name === 'write_case_study_continuation') generated = { skip: true }
      if (name === 'write_portfolio_cover')
        generated = {
          eyebrow: 'Synthetic portfolio',
          title: 'Synthetic portfolio for transport verification',
          subtitle: 'Synthetic subtitle for transport verification only.',
          reviewer_notes: [],
        }
      // "Let AI choose" (docs/ai-design-plan.md): a synthetic design and the text of a designed page.
      if (name === 'design_canvas') {
        const input = lastJson()
        const count = Math.min(Math.max(Number(input.pages) || 3, 1), 16)
        const text = (id, role, x, y, w, h, style = {}) => ({
          id,
          kind: 'text',
          role,
          x,
          y,
          w,
          h,
          style,
          brief: `Synthetic ${role} for transport verification only.`,
        })
        const cover = {
          purpose: 'Synthetic cover for transport verification only.',
          questions: ['Synthetic question?'],
          background: 'paper',
          frames: [
            {
              id: 'band',
              kind: 'shape',
              role: 'panel',
              x: 0,
              y: 0,
              w: 2100,
              h: 1700,
              shape: 'rect',
              style: { fill: 'primary' },
            },
            text('title', 'title', 200, 480, 1500, 760, { color: 'paper', size: 40 }),
            text('subtitle', 'subtitle', 200, 1300, 1400, 260, { color: 'paper', size: 13 }),
          ],
        }
        const page = (n) => ({
          purpose: `Synthetic page ${n} for transport verification only.`,
          questions: [`Synthetic question ${n}?`],
          background: 'paper',
          frames: [
            text('heading', 'heading', 200, 200, 1700, 300, { size: 26 }),
            text('body', 'body', 200, 700, 1700, 1500, { size: 10 }),
          ],
        })
        generated = {
          system: {
            name: 'Synthetic system',
            palette: {
              ink: '#14213d',
              paper: '#f6f4ee',
              surface: '#ebe7dc',
              primary: '#14213d',
              accent: '#f2a900',
              muted: '#4b5563',
            },
            fonts: { heading: 'display', body: 'sans' },
            scale: { caption: 8, body: 10, lead: 12, heading: 26, title: 40 },
            grid: { margin: 200, columns: 6, gutter: 60 },
          },
          pages: [cover, ...Array.from({ length: count - 1 }, (_, i) => page(i + 2))],
          reviewer_notes: ['Synthetic output: not a quality assertion.'],
        }
      }
      if (name === 'write_design_page') {
        const input = lastJson()
        const ids = [...String(input.sources ?? '').matchAll(/Source chunk ID: ([^;]+);/g)].map(
          (m) => m[1]
        )
        generated = {
          frames: (input.frames ?? []).map((frame) => ({
            id: frame.id,
            text: 'Synthetic text for transport verification only.',
            chunks: frame.cite ? ids.slice(0, 1) : [],
          })),
          claims: [],
          summary: 'Synthetic summary.',
          reviewer_notes: ['Synthetic output: not a quality assertion.'],
        }
      }
      if (name === 'fill_document_outline') {
        const raw = body.messages
          .flatMap((message) =>
            typeof message.content === 'string'
              ? [message.content]
              : (message.content ?? [])
                  .filter((part) => part.type === 'text')
                  .map((part) => part.text)
          )
          .findLast((text) => text.startsWith('{'))
        const input = JSON.parse(raw)
        generated = {
          sections: input.outline.map((section) => ({
            key: section.key,
            content: [
              {
                type: 'paragraph',
                content: [
                  {
                    type: 'text',
                    text: 'Synthetic section content for transport verification only.',
                  },
                ],
              },
            ],
          })),
        }
      }
      return send(200, {
        id: 'synthetic-completion',
        object: 'chat.completion',
        created: 1700000000,
        model: body.model,
        choices: [
          {
            index: 0,
            message: {
              role: 'assistant',
              content: null,
              tool_calls: [
                {
                  id: 'fixture-call',
                  type: 'function',
                  function: {
                    name,
                    arguments: JSON.stringify(
                      generated ?? {
                        type: 'doc',
                        content: [
                          {
                            type: 'heading',
                            attrs: { level: 1 },
                            content: [{ type: 'text', text: 'Local integration fixture' }],
                          },
                          {
                            type: 'paragraph',
                            content: [
                              {
                                type: 'text',
                                text: 'Synthetic output for transport and tenancy verification only.',
                              },
                            ],
                          },
                        ],
                      }
                    ),
                  },
                },
              ],
            },
            finish_reason: 'tool_calls',
          },
        ],
        usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 },
      })
    }
    return send(501, { error: { message: 'Endpoint not modeled' } })
  })
  .listen(process.env.PORT)
