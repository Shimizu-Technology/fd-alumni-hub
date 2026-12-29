/**
 * One jump shot at the hoop in the class finder: a real parabola in three
 * dimensions, a net made of string that the ball pushes through, and nothing
 * running once the net is still.
 *
 * Lengths are in rim radii (9 inches). The drawing works in the stage's own
 * 440 x 412 space, so the picture and the physics scale together.
 */
export const STAGE = { width: 440, height: 412, rimX: 303, rimY: 206, rim: 33 }

const BALL = 0.52
const CAMERA = 20
const EYE = 5
const GRAVITY = 64
const APEX = 2.5
const START = { y: -6.1, z: 15 }
const RING = 12
const ROWS = 6
const NET_LENGTH = 1.9
const STEP = 1 / 120
const SPIN_FRAMES = 14
const SPRITE = 176

type Ball = { x: number; y: number; z: number; vx: number; vy: number; vz: number; spin: number; through: boolean; out: boolean; onScore: () => void }
type Strand = [from: number, to: number, length: number]

export type ShotEngine = {
  /** Throws from `fromX` (0 to 1 across the stage). Calls back when the ball drops through. */
  shoot: (fromX: number, onScore: () => void) => void
  /** Draws the ball ahead of time so the first shot starts on the tap. */
  warm: () => void
  resize: () => void
  destroy: () => void
}

export function createShot(canvas: HTMLCanvasElement): ShotEngine | null {
  const context = canvas.getContext('2d')
  if (!context) return null
  const ctx = context
  const rest = restNet()
  const strands = netStrands(rest)
  const net = Float64Array.from(rest)
  const last = Float64Array.from(rest)
  let balls: Ball[] = []
  let frame = 0
  let clock = 0
  let debt = 0
  let settle = 0
  let stopWarming = () => {}

  function resize() {
    const width = canvas.clientWidth
    if (!width) return
    const ratio = Math.min(window.devicePixelRatio || 1, 2)
    canvas.width = Math.round(width * ratio)
    canvas.height = Math.round((width * STAGE.height) / STAGE.width * ratio)
    draw()
  }

  function shoot(fromX: number, onScore: () => void) {
    // Quick taps share the ball already in the air; it lands for the latest one.
    const flying = balls.find((ball) => !ball.through)
    if (flying) {
      flying.onScore = onScore
      return
    }
    const near = CAMERA / (CAMERA - START.z)
    const x = (fromX * STAGE.width - STAGE.rimX) / (STAGE.rim * near)
    const vy = Math.sqrt(2 * GRAVITY * (APEX - START.y))
    const flight = vy / GRAVITY + Math.sqrt((2 * APEX) / GRAVITY)
    const aim = (Math.random() - 0.5) * 0.3
    balls = [{ x, y: START.y, z: START.z, vx: (aim - x) / flight, vy, vz: -START.z / flight, spin: Math.random() * 3, through: false, out: false, onScore }]
    settle = 0
    if (!frame) {
      clock = performance.now()
      debt = 0
      frame = requestAnimationFrame(tick)
    }
  }

  function tick(now: number) {
    // A dropped frame slows the shot for a moment instead of jumping it.
    debt += Math.min((now - clock) / 1000, 0.05)
    clock = now
    while (debt >= STEP) {
      advance()
      debt -= STEP
    }
    if (!balls.length && settle > 1.1) {
      net.set(rest)
      last.set(rest)
      frame = 0
      draw()
      return
    }
    draw()
    frame = requestAnimationFrame(tick)
  }

  function advance() {
    settle = balls.some((ball) => !ball.through || ball.y > -3) ? 0 : settle + STEP
    for (const ball of balls) {
      ball.vy -= GRAVITY * STEP
      ball.x += ball.vx * STEP
      ball.y += ball.vy * STEP
      ball.z += ball.vz * STEP
      ball.spin += (ball.through ? 5 : 11) * STEP
      if (!ball.through && ball.vy < 0 && ball.y <= 0) {
        // The net takes the forward speed; the ball only keeps falling.
        ball.through = true
        ball.vx *= 0.1
        ball.vz *= 0.05
        ball.vy *= 0.62
        ball.onScore()
      }
      if (ball.through && !ball.out && ball.y < -NET_LENGTH - 0.1) {
        ball.out = true
        whip()
      }
    }
    balls = balls.filter((ball) => ball.y > -14)

    for (let index = RING * 3; index < net.length; index += 1) {
      const speed = (net[index] - last[index]) * 0.975
      last[index] = net[index]
      net[index] += speed + (rest[index] - net[index]) * 0.007 - (index % 3 === 1 ? 14 * STEP * STEP : 0)
    }
    for (let pass = 0; pass < 4; pass += 1) {
      for (const [from, to, length] of strands) pull(from * 3, to * 3, length)
      for (const ball of balls) if (ball.through) push(ball)
    }
  }

  /** The stretched string snaps up as the ball leaves it: the swish. */
  function whip() {
    for (let index = RING * 3; index < net.length; index += 3) {
      const depth = Math.floor(index / 3 / RING) / (ROWS - 1)
      last[index + 1] -= 0.075 * depth * depth
      last[index] -= 0.009 * depth * Math.cos(index)
      last[index + 2] += 0.012 * depth
    }
  }

  function pull(a: number, b: number, length: number) {
    const x = net[b] - net[a]
    const y = net[b + 1] - net[a + 1]
    const z = net[b + 2] - net[a + 2]
    const far = Math.hypot(x, y, z)
    if (far <= length || !far) return
    const share = (far - length) / far
    const top = a < RING * 3 ? 0 : 0.5
    const low = 1 - top
    net[a] += x * share * top
    net[a + 1] += y * share * top
    net[a + 2] += z * share * top
    net[b] -= x * share * low
    net[b + 1] -= y * share * low
    net[b + 2] -= z * share * low
  }

  function push(ball: Ball) {
    for (let index = RING * 3; index < net.length; index += 3) {
      const x = net[index] - ball.x
      const y = net[index + 1] - ball.y
      const z = net[index + 2] - ball.z
      const far = Math.hypot(x, y, z)
      if (far >= BALL + 0.03 || !far) continue
      const scale = (BALL + 0.03) / far
      net[index] = ball.x + x * scale
      net[index + 1] = ball.y + y * scale - 0.004
      net[index + 2] = ball.z + z * scale
    }
  }

  function draw() {
    const scale = canvas.width / STAGE.width
    ctx.setTransform(scale, 0, 0, scale, 0, 0)
    ctx.clearRect(0, 0, STAGE.width, STAGE.height)
    const inside = balls.filter((ball) => ball.through)
    drawRim(false)
    drawNet(false)
    inside.forEach(drawBall)
    drawNet(true)
    drawRim(true)
    balls.filter((ball) => !ball.through).forEach(drawBall)
  }

  function drawRim(near: boolean) {
    ctx.lineCap = 'round'
    for (const [color, width, drop] of [['#8f2c12', 4.4, 0.7], ['#e2562a', 3.2, 0]] as const) {
      ctx.strokeStyle = color
      ctx.lineWidth = width
      ctx.beginPath()
      for (let step = 0; step <= 16; step += 1) {
        const angle = (near ? 0 : Math.PI) + (step / 16) * Math.PI
        const [x, y] = project(Math.cos(angle), 0, Math.sin(angle))
        if (step) ctx.lineTo(x, y + drop)
        else ctx.moveTo(x, y + drop)
      }
      ctx.stroke()
    }
  }

  function drawNet(near: boolean) {
    ctx.strokeStyle = near ? '#ffffff' : 'rgba(224, 214, 208, .62)'
    ctx.lineWidth = near ? 1.7 : 1.25
    ctx.beginPath()
    for (const [from, to] of strands) {
      const a = from * 3
      const b = to * 3
      if ((net[a + 2] + net[b + 2] >= 0) !== near) continue
      const [ax, ay] = project(net[a], net[a + 1], net[a + 2])
      const [bx, by] = project(net[b], net[b + 1], net[b + 2])
      ctx.moveTo(ax, ay)
      ctx.lineTo(bx, by)
    }
    ctx.stroke()
  }

  function drawBall(ball: Ball) {
    const [x, y, near] = project(ball.x, ball.y, ball.z)
    const radius = BALL * STAGE.rim * near
    const turn = ((ball.spin % Math.PI) + Math.PI) % Math.PI
    ctx.drawImage(ballSprite(Math.floor((turn / Math.PI) * SPIN_FRAMES)), x - radius, y - radius, radius * 2, radius * 2)
  }

  resize()
  return {
    shoot,
    resize,
    warm: () => {
      stopWarming()
      stopWarming = warmBall()
    },
    destroy: () => {
      stopWarming()
      cancelAnimationFrame(frame)
      frame = 0
      balls = []
    },
  }
}

/** Seen from the floor, a little below the rim, so its near edge sits higher. */
function project(x: number, y: number, z: number): [number, number, number] {
  const near = CAMERA / (CAMERA - z)
  return [STAGE.rimX + STAGE.rim * x * near, STAGE.rimY - STAGE.rim * ((y + EYE) * near - EYE), near]
}

function restNet() {
  const points = new Float64Array(RING * ROWS * 3)
  for (let row = 0; row < ROWS; row += 1) {
    const depth = row / (ROWS - 1)
    const radius = 1 - 0.56 * Math.sin((depth * Math.PI) / 2) ** 0.9
    for (let index = 0; index < RING; index += 1) {
      const angle = ((index + (row % 2) / 2) / RING) * Math.PI * 2
      points.set([Math.cos(angle) * radius, -depth * NET_LENGTH, Math.sin(angle) * radius], (row * RING + index) * 3)
    }
  }
  return points
}

/** Diamonds: every knot ties to the two below it. */
function netStrands(points: Float64Array): Strand[] {
  const strands: Strand[] = []
  for (let row = 0; row < ROWS - 1; row += 1) {
    for (let index = 0; index < RING; index += 1) {
      const from = row * RING + index
      for (const side of row % 2 ? [0, 1] : [0, -1]) {
        const to = (row + 1) * RING + ((index + side + RING) % RING)
        strands.push([from, to, Math.hypot(points[from * 3] - points[to * 3], points[from * 3 + 1] - points[to * 3 + 1], points[from * 3 + 2] - points[to * 3 + 2]) * 1.09])
      }
    }
  }
  return strands
}

const sprites: HTMLCanvasElement[] = []

/** Draws one turn of the ball in idle moments; a frame costs a few milliseconds. */
function warmBall() {
  const idle = window.requestIdleCallback || ((run: () => void) => window.setTimeout(run, 60))
  // Safari has neither idle call.
  const cancel = window.cancelIdleCallback || ((id: number) => window.clearTimeout(id))
  let waiting = 0
  const next = (index: number) => {
    if (index >= SPIN_FRAMES) return
    ballSprite(index)
    waiting = idle(() => next(index + 1))
  }
  waiting = idle(() => next(0))
  return () => cancel(waiting)
}

/** A lit, pebbled leather ball at one angle of backspin. */
function ballSprite(index: number) {
  if (sprites[index]) return sprites[index]
  const canvas = document.createElement('canvas')
  canvas.width = SPRITE
  canvas.height = SPRITE
  const ctx = canvas.getContext('2d')
  sprites[index] = canvas
  if (!ctx) return canvas
  const image = ctx.createImageData(SPRITE, SPRITE)
  const angle = (index / SPIN_FRAMES) * Math.PI
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const half = SPRITE / 2
  for (let row = 0; row < SPRITE; row += 1) {
    for (let column = 0; column < SPRITE; column += 1) {
      const x = (column + 0.5 - half) / (half - 1)
      const y = (half - row - 0.5) / (half - 1)
      const flat = x * x + y * y
      if (flat > 1.03) continue
      const z = Math.sqrt(Math.max(0, 1 - flat))
      // Tilt, then spin about the shooter's left-to-right axis.
      const tx = x * 0.94 + y * 0.34
      const ty = y * 0.94 - x * 0.34
      const py = ty * cos - z * sin
      const pz = ty * sin + z * cos
      const bow = Math.abs(tx) - (0.5 + 0.26 * py * py)
      const seam = Math.min(Math.abs(tx), Math.abs(py), Math.abs(bow) * 0.86)
      const line = Math.min(1, Math.max(0, (seam - 0.018) / 0.022))
      const pebble = Math.sin(tx * 61 + pz * 23) * Math.sin(py * 67 - pz * 31)
      const light = Math.max(0, -0.42 * x + 0.66 * y + 0.62 * z)
      const shine = Math.max(0, -0.3 * x + 0.5 * y + 0.81 * z) ** 26 * 46
      const shade = (0.42 + 0.72 * light) * (1 + pebble * 0.05) * (0.72 + 0.28 * z)
      const color = bow > 0 ? [232, 176, 118] : [214, 92, 38]
      const at = (row * SPRITE + column) * 4
      for (let channel = 0; channel < 3; channel += 1) {
        const leather = color[channel] * shade + shine
        image.data[at + channel] = leather * line + [30, 14, 10][channel] * (0.6 + light * 0.6) * (1 - line)
      }
      image.data[at + 3] = Math.min(1, Math.max(0, (1.015 - Math.sqrt(flat)) * half * 0.8)) * 255
    }
  }
  ctx.putImageData(image, 0, 0)
  return canvas
}
