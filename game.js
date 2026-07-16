/**
 * Vox Hopper - Core Game Script
 * Implements:
 * 1. Web Audio API mic input processing (RMS calculation)
 * 2. 2D Canvas Platformer Engine with custom physics
 * 3. Cute procedurally animated character responding to voice
 * 4. Procedural level generation with platforms, spikes, and coins
 * 5. Retro sound synthesis using Web Audio oscillators
 * 6. High-performance particle effects
 */

// --- GAME STATE ---
const STATE = {
    START: 'start',
    PLAYING: 'playing',
    PAUSED: 'paused',
    GAMEOVER: 'gameover'
};

let currentGameState = STATE.START;
let score = 0;
let highScore = parseInt(localStorage.getItem('vox_hopper_highscore')) || 0;
let lastTime = 0;
let accumulatedTime = 0;
const targetFrameTime = 1000 / 60; // 60 FPS target

// --- CANVAS SETUP ---
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
let width = window.innerWidth;
let height = window.innerHeight;

function resizeCanvas() {
    width = window.innerWidth;
    height = window.innerHeight;
    
    // Scale for high DPI displays to make canvas sharp
    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.scale(dpr, dpr);
}
window.addEventListener('resize', resizeCanvas);
resizeCanvas();

// --- AUDIO CONFIG & INPUT ---
let audioCtx = null;
let analyser = null;
let microphone = null;
let javascriptNode = null;
let isMicActive = false;

// Calibration state
let micVolume = 0; // 0 to 100
let smoothedVolume = 0;
let walkThreshold = 15; // default
let jumpThreshold = 50; // default

// Select DOM elements
const startScreen = document.getElementById('startScreen');
const hud = document.getElementById('hud');
const pauseScreen = document.getElementById('pauseScreen');
const gameOverScreen = document.getElementById('gameOverScreen');

const walkSlider = document.getElementById('walkSlider');
const jumpSlider = document.getElementById('jumpSlider');
const walkValue = document.getElementById('walkValue');
const jumpValue = document.getElementById('jumpValue');
const walkMarker = document.getElementById('walkMarker');
const jumpMarker = document.getElementById('jumpMarker');

const pauseWalkSlider = document.getElementById('pauseWalkSlider');
const pauseJumpSlider = document.getElementById('pauseJumpSlider');
const pauseWalkValue = document.getElementById('pauseWalkValue');
const pauseJumpValue = document.getElementById('pauseJumpValue');

const calibMeter = document.getElementById('calibMeter');
const miniMeterBar = document.getElementById('miniMeterBar');
const miniWalkMarker = document.getElementById('miniWalkMarker');
const miniJumpMarker = document.getElementById('miniJumpMarker');

const micBtn = document.getElementById('micBtn');
const startBtn = document.getElementById('startBtn');
const scoreVal = document.getElementById('scoreVal');
const highScoreVal = document.getElementById('highScoreVal');
const finalScoreVal = document.getElementById('finalScoreVal');
const bestScoreVal = document.getElementById('bestScoreVal');
const newHighScoreLabel = document.getElementById('newHighScoreLabel');

const pauseBtn = document.getElementById('pauseBtn');
const resumeBtn = document.getElementById('resumeBtn');
const restartBtn = document.getElementById('restartBtn');
const backToMenuBtn = document.getElementById('backToMenuBtn');

// --- SYNTHESIZED SOUND EFFECTS ---
// Custom synth sounds using Web Audio API to prevent loading delay/errors
function playSound(type) {
    if (!audioCtx) return;
    
    // Create nodes
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    
    const now = audioCtx.currentTime;
    
    if (type === 'jump') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(150, now);
        osc.frequency.exponentialRampToValueAtTime(450, now + 0.15);
        
        gain.gain.setValueAtTime(0.15, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.18);
        
        osc.start(now);
        osc.stop(now + 0.18);
    } 
    else if (type === 'coin') {
        osc.type = 'sine';
        // Ding!
        osc.frequency.setValueAtTime(987.77, now); // B5
        osc.frequency.setValueAtTime(1318.51, now + 0.08); // E6
        
        gain.gain.setValueAtTime(0.1, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.25);
        
        osc.start(now);
        osc.stop(now + 0.25);
    } 
    else if (type === 'land') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(80, now);
        osc.frequency.exponentialRampToValueAtTime(30, now + 0.08);
        
        gain.gain.setValueAtTime(0.08, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.1);
        
        osc.start(now);
        osc.stop(now + 0.1);
    }
    else if (type === 'death') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(300, now);
        osc.frequency.linearRampToValueAtTime(60, now + 0.4);
        
        gain.gain.setValueAtTime(0.2, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.45);
        
        osc.start(now);
        osc.stop(now + 0.45);
    }
}

// --- SETUP MICROPHONE ---
async function setupMicrophone() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        alert("Microphone API is not supported or is blocked in this context.\n\n" +
              "👉 Make sure you are using: http://localhost:8080 or http://127.0.0.1:8080\n\n" +
              "Note: Modern browsers block microphone access on network IP addresses (like http://192.168.x.x) or file:// paths because they are not secure origins.");
        return;
    }

    try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        
        // Initialize Audio Context on user gesture
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        analyser = audioCtx.createAnalyser();
        analyser.fftSize = 512;
        
        microphone = audioCtx.createMediaStreamSource(stream);
        microphone.connect(analyser);
        
        isMicActive = true;
        
        // Update UI
        micBtn.innerHTML = `
            <svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"></path>
                <path d="M19 10v2a7 7 0 0 1-14 0v-2"></path>
                <line x1="12" x2="12" y1="19" y2="22"></line>
                <circle cx="12" cy="12" r="10" stroke="#00ffcc" stroke-dasharray="4 4" stroke-width="1.5"></circle>
            </svg>
            <span>Mic Calibrated</span>
        `;
        micBtn.classList.remove('primary');
        micBtn.classList.add('success');
        micBtn.style.pointerEvents = 'none'; // prevent re-clicking
        
        startBtn.classList.remove('disabled');
        startBtn.disabled = false;
        
        // Start reading mic loop
        readMicrophone();
    } catch (err) {
        console.error("Error accessing microphone:", err);
        alert("Could not access microphone: " + err.message + "\n\n" +
              "Please check:\n" +
              "1. Microphone permissions are allowed for this site (click the lock icon in the address bar).\n" +
              "2. A microphone device is connected and active on your system.\n" +
              "3. You did not block access in a previous prompt.");
    }
}

function readMicrophone() {
    if (!isMicActive || !analyser) return;
    
    const bufferLength = analyser.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);
    
    const updateVolume = () => {
        if (currentGameState === STATE.PAUSED) {
            // Keep reading mic volume even when paused to show in settings calibration
            analyser.getByteTimeDomainData(dataArray);
        } else {
            analyser.getByteTimeDomainData(dataArray);
        }
        
        // Calculate Root Mean Square (RMS) of audio buffer
        let sum = 0;
        for (let i = 0; i < bufferLength; i++) {
            const val = (dataArray[i] - 128) / 128; // Normalize to -1.0 to 1.0
            sum += val * val;
        }
        const rms = Math.sqrt(sum / bufferLength);
        
        // Scale to 0-100 and apply auto-sensitivity tuning
        let targetVol = rms * 350; // multiplier to boost standard mic signal
        if (targetVol > 100) targetVol = 100;
        
        // Exponential smoothing (0.3 weight to new value to reduce noise but remain fast)
        smoothedVolume = smoothedVolume * 0.65 + targetVol * 0.35;
        micVolume = Math.round(smoothedVolume);
        
        // Update UI meters
        if (currentGameState === STATE.START) {
            calibMeter.style.width = `${micVolume}%`;
            // Color changes depending on thresholds
            if (micVolume >= jumpThreshold) {
                calibMeter.style.background = 'var(--color-danger)';
            } else if (micVolume >= walkThreshold) {
                calibMeter.style.background = 'var(--color-success)';
            } else {
                calibMeter.style.background = 'var(--text-muted)';
            }
        } else if (currentGameState === STATE.PLAYING || currentGameState === STATE.PAUSED) {
            miniMeterBar.style.width = `${micVolume}%`;
            if (micVolume >= jumpThreshold) {
                miniMeterBar.style.background = 'var(--color-danger)';
            } else if (micVolume >= walkThreshold) {
                miniMeterBar.style.background = 'var(--color-success)';
            } else {
                miniMeterBar.style.background = 'var(--text-muted)';
            }
        }
        
        requestAnimationFrame(updateVolume);
    };
    
    updateVolume();
}

// Bind Sliders & UI Controls
function syncThresholds(type, val) {
    if (type === 'walk') {
        walkThreshold = parseInt(val);
        walkValue.textContent = `${walkThreshold}%`;
        pauseWalkValue.textContent = `${walkThreshold}%`;
        
        walkSlider.value = walkThreshold;
        pauseWalkSlider.value = walkThreshold;
        
        walkMarker.style.left = `${walkThreshold}%`;
        miniWalkMarker.style.left = `${walkThreshold}%`;
    } else if (type === 'jump') {
        jumpThreshold = parseInt(val);
        jumpValue.textContent = `${jumpThreshold}%`;
        pauseJumpValue.textContent = `${jumpThreshold}%`;
        
        jumpSlider.value = jumpThreshold;
        pauseJumpSlider.value = jumpThreshold;
        
        jumpMarker.style.left = `${jumpThreshold}%`;
        miniJumpMarker.style.left = `${jumpThreshold}%`;
    }
}

walkSlider.addEventListener('input', (e) => syncThresholds('walk', e.target.value));
pauseWalkSlider.addEventListener('input', (e) => syncThresholds('walk', e.target.value));
jumpSlider.addEventListener('input', (e) => {
    // Jump threshold must be larger than walk threshold
    let val = Math.max(parseInt(e.target.value), walkThreshold + 2);
    syncThresholds('jump', val);
});
pauseJumpSlider.addEventListener('input', (e) => {
    let val = Math.max(parseInt(e.target.value), walkThreshold + 2);
    syncThresholds('jump', val);
});

micBtn.addEventListener('click', setupMicrophone);
startBtn.addEventListener('click', startGame);

// --- GAME LOGIC ---
const GRAVITY = 0.55;
const WALK_SPEED = 3.6;
const MAX_JUMP_FORCE = 15;
const MIN_JUMP_FORCE = 8.5;

// Player configuration
const player = {
    x: 100,
    y: 0,
    vx: 0,
    vy: 0,
    radius: 18,
    width: 36,
    height: 36,
    isGrounded: false,
    
    // Animation attributes
    squishX: 1,
    squishY: 1,
    eyeScaleY: 1,
    mouthScaleY: 0,
    trailTimer: 0,
    
    reset() {
        this.x = 150;
        this.y = height * 0.72 - this.radius;
        this.vx = 0;
        this.vy = 0;
        this.isGrounded = true;
        this.squishX = 1;
        this.squishY = 1;
        this.eyeScaleY = 1;
        this.mouthScaleY = 0;
    },
    
    update(dt) {
        // Voice Action Commands
        if (isMicActive) {
            if (micVolume >= jumpThreshold) {
                // Shout command -> Jump!
                if (this.isGrounded) {
                    // Jump velocity matches volume strength (so louder shout = higher jump)
                    const volumeIntensity = (micVolume - jumpThreshold) / (100 - jumpThreshold);
                    const jumpForce = MIN_JUMP_FORCE + volumeIntensity * (MAX_JUMP_FORCE - MIN_JUMP_FORCE);
                    
                    this.vy = -jumpForce;
                    this.isGrounded = false;
                    
                    // Sound feedback
                    playSound('jump');
                    
                    // Jump squish animation (stretch upwards)
                    this.squishX = 0.7;
                    this.squishY = 1.3;
                    
                    // Create jump particles
                    createJumpCloud(this.x, this.y + this.radius);
                }
                // Boost speed slightly while screaming in mid-air
                this.vx = WALK_SPEED * 1.15;
            } 
            else if (micVolume >= walkThreshold) {
                // Hum/Speak command -> Walk forward
                this.vx = WALK_SPEED;
            } 
            else {
                // Silence -> Stop moving
                this.vx *= 0.85; // Decelerate quickly
            }
        } else {
            // Fallback key controls for debugging/testing
            if (keys['Space'] || keys['ArrowUp']) {
                if (this.isGrounded) {
                    this.vy = -MIN_JUMP_FORCE;
                    this.isGrounded = false;
                    playSound('jump');
                    this.squishX = 0.7;
                    this.squishY = 1.3;
                    createJumpCloud(this.x, this.y + this.radius);
                }
                this.vx = WALK_SPEED;
            } else if (keys['KeyD'] || keys['ArrowRight']) {
                this.vx = WALK_SPEED;
            } else {
                this.vx *= 0.85;
            }
        }
        
        // Apply Gravity
        this.vy += GRAVITY * dt;
        
        // Apply Velocities
        this.x += this.vx * dt;
        this.y += this.vy * dt;
        
        // Floor Safety Ground Check (Linear ground fallback)
        const groundY = height * 0.72 - this.radius;
        if (this.y >= groundY) {
            this.y = groundY;
            this.vy = 0;
            if (!this.isGrounded) {
                this.isGrounded = true;
                // Landing squish
                this.squishX = 1.3;
                this.squishY = 0.7;
                playSound('land');
                createJumpCloud(this.x, this.y + this.radius);
            }
        }
        
        // Animate squash recovery (lerp back to 1.0)
        this.squishX += (1 - this.squishX) * 0.15 * dt;
        this.squishY += (1 - this.squishY) * 0.15 * dt;
        
        // Random blinking
        if (Math.random() < 0.015) {
            this.eyeScaleY = 0.1;
        } else {
            this.eyeScaleY += (1 - this.eyeScaleY) * 0.25 * dt;
        }
        
        // Mouth opens relative to voice input
        this.mouthScaleY = Math.min(micVolume / 75, 1.2);
        
        // Emit movement trails
        if (Math.abs(this.vx) > 1.5 && this.isGrounded) {
            this.trailTimer += dt;
            if (this.trailTimer > 6) {
                createRunTrail(this.x - 10, this.y + this.radius);
                this.trailTimer = 0;
            }
        }
    },
    
    draw() {
        ctx.save();
        ctx.translate(this.x, this.y);
        ctx.scale(this.squishX, this.squishY);
        
        // Blob Glow Effect
        ctx.shadowColor = 'rgba(138, 43, 226, 0.6)';
        ctx.shadowBlur = 15;
        
        // Character Body (Gradient blob)
        const gradient = ctx.createRadialGradient(-3, -3, 2, 0, 0, this.radius);
        gradient.addColorStop(0, '#d1c4e9');
        gradient.addColorStop(0.3, '#7c4dff');
        gradient.addColorStop(1, '#4a148c');
        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.arc(0, 0, this.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0; // Reset shadow
        
        // Eyes (Look in moving direction)
        const lookAhead = Math.sign(this.vx) * 3;
        const eyeOffset = 6;
        
        // Eye circles
        ctx.fillStyle = '#ffffff';
        // Left eye
        ctx.beginPath();
        ctx.ellipse(-eyeOffset + lookAhead, -3, 4, 6 * this.eyeScaleY, 0, 0, Math.PI * 2);
        ctx.fill();
        // Right eye
        ctx.beginPath();
        ctx.ellipse(eyeOffset + lookAhead, -3, 4, 6 * this.eyeScaleY, 0, 0, Math.PI * 2);
        ctx.fill();
        
        // Pupils
        ctx.fillStyle = '#000000';
        ctx.beginPath();
        ctx.arc(-eyeOffset + lookAhead + (this.vx > 0 ? 1 : -0.5), -3, 2, 0, Math.PI * 2);
        ctx.arc(eyeOffset + lookAhead + (this.vx > 0 ? 0.5 : -1), -3, 2, 0, Math.PI * 2);
        ctx.fill();
        
        // Mouth
        ctx.fillStyle = '#4a148c';
        ctx.beginPath();
        if (this.mouthScaleY > 0.15) {
            // Scream open mouth
            ctx.ellipse(lookAhead, 5, 4, 6 * this.mouthScaleY, 0, 0, Math.PI * 2);
        } else {
            // Small smile/flat line
            ctx.arc(lookAhead, 4, 3, 0, Math.PI);
        }
        ctx.fill();
        
        ctx.restore();
    }
};

// --- PLATFORMS & LEVEL GENERATION ---
let platforms = [];
let stars = [];
let obstacles = [];
let cameraX = 0;
let nextPlatformX = 0;

class Platform {
    constructor(x, width) {
        this.x = x;
        this.width = width;
        this.glowHue = Math.floor(Math.random() * 60) + 260; // purple/pink range
    }
    
    get y() {
        return height * 0.72;
    }
    
    get height() {
        return height * 0.28 + 100;
    }
    
    draw() {
        const currentY = this.y;
        ctx.save();
        
        // Glow effect
        ctx.shadowColor = `hsla(${this.glowHue}, 80%, 60%, 0.4)`;
        ctx.shadowBlur = 12;
        
        // Seamless main block fill
        const gradient = ctx.createLinearGradient(this.x, currentY, this.x, currentY + 40);
        gradient.addColorStop(0, '#1a1f33');
        gradient.addColorStop(1, '#0c0e18');
        ctx.fillStyle = gradient;
        ctx.fillRect(this.x, currentY, this.width, this.height);
        
        // Neon glowing top border only (no vertical seams)
        ctx.strokeStyle = `hsla(${this.glowHue}, 90%, 65%, 0.85)`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(this.x, currentY);
        ctx.lineTo(this.x + this.width, currentY);
        ctx.stroke();
        
        ctx.restore();
    }
}

class Star {
    constructor(x, yOffset) {
        this.x = x;
        this.yOffset = yOffset; // Height above ground
        this.radius = 10;
        this.collected = false;
        this.pulse = 0;
    }
    
    get y() {
        return height * 0.72 - this.yOffset;
    }
    
    update(dt) {
        this.pulse += 0.06 * dt;
    }
    
    draw() {
        if (this.collected) return;
        
        const currentY = this.y;
        ctx.save();
        const pulseScale = 1.0 + Math.sin(this.pulse) * 0.15;
        const outerRad = this.radius * pulseScale;
        const innerRad = outerRad * 0.45;
        
        ctx.shadowColor = 'rgba(255, 215, 0, 0.85)';
        ctx.shadowBlur = 12;
        
        ctx.fillStyle = '#ffd700'; // Golden star color
        
        // Draw 5-pointed star
        let rot = Math.PI / 2 * 3;
        let x = this.x;
        let y = currentY;
        let step = Math.PI / 5;

        ctx.beginPath();
        ctx.moveTo(this.x, currentY - outerRad);
        for (let i = 0; i < 5; i++) {
            x = this.x + Math.cos(rot) * outerRad;
            y = currentY + Math.sin(rot) * outerRad;
            ctx.lineTo(x, y);
            rot += step;

            x = this.x + Math.cos(rot) * innerRad;
            y = currentY + Math.sin(rot) * innerRad;
            ctx.lineTo(x, y);
            rot += step;
        }
        ctx.lineTo(this.x, currentY - outerRad);
        ctx.closePath();
        ctx.fill();
        
        // Core highlight
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        let innerRot = Math.PI / 2 * 3;
        let hOuter = outerRad * 0.45;
        let hInner = innerRad * 0.45;
        ctx.moveTo(this.x, currentY - hOuter);
        for (let i = 0; i < 5; i++) {
            let hx = this.x + Math.cos(innerRot) * hOuter;
            let hy = currentY + Math.sin(innerRot) * hOuter;
            ctx.lineTo(hx, hy);
            innerRot += step;

            hx = this.x + Math.cos(innerRot) * hInner;
            hy = currentY + Math.sin(innerRot) * hInner;
            ctx.lineTo(hx, hy);
            innerRot += step;
        }
        ctx.lineTo(this.x, currentY - hOuter);
        ctx.closePath();
        ctx.fill();
        
        ctx.restore();
    }
}

class Obstacle {
    constructor(x, width = 30) {
        this.x = x;
        this.width = width;
        this.height = 24;
    }
    
    get y() {
        return height * 0.72;
    }
    
    draw() {
        const currentY = this.y;
        ctx.save();
        // Red glowing warning spikes
        ctx.shadowColor = 'rgba(255, 0, 85, 0.8)';
        ctx.shadowBlur = 10;
        ctx.fillStyle = 'var(--color-danger)';
        
        ctx.beginPath();
        // Draw 3 small triangular spikes in sequence
        const spikeCount = 3;
        const spikeWidth = this.width / spikeCount;
        for (let i = 0; i < spikeCount; i++) {
            const startX = this.x + i * spikeWidth;
            ctx.moveTo(startX, currentY);
            ctx.lineTo(startX + spikeWidth / 2, currentY - this.height);
            ctx.lineTo(startX + spikeWidth, currentY);
        }
        ctx.closePath();
        ctx.fill();
        ctx.restore();
    }
}

function initLevel() {
    platforms = [];
    stars = [];
    obstacles = [];
    cameraX = 0;
    
    // Safety starting platform (flat, wide start area)
    platforms.push(new Platform(-100, 800));
    
    // Seed initial batch of platforms ahead
    for (let i = 0; i < 6; i++) {
        generateNextPlatform();
    }
}

function generateNextPlatform() {
    const lastPlatform = platforms[platforms.length - 1];
    const x = lastPlatform.x + lastPlatform.width; // 0 gap -> continuous ground
    const width = 600;
    
    const newPlatform = new Platform(x, width);
    platforms.push(newPlatform);
    
    // Add Stars on top
    // Place them at different elevations so jumping / voice scaling is required
    const starCount = Math.floor(Math.random() * 3) + 1;
    const spacing = 120;
    const starStartX = x + (width - (starCount - 1) * spacing) / 2;
    
    for (let i = 0; i < starCount; i++) {
        // Heights: Low (humming/walking), Mid, High (loud shout/scream)
        const heightsList = [60, 130, 210];
        const randomHeight = heightsList[Math.floor(Math.random() * heightsList.length)];
        stars.push(new Star(starStartX + i * spacing, randomHeight));
    }
    
    // Add Spikes on top (starts after reaching score 2)
    if (score >= 2 && Math.random() < 0.28) {
        // Place spike on the ground
        const spikeX = x + 120 + Math.random() * (width - 240);
        obstacles.push(new Obstacle(spikeX));
    }
}

// --- PARTICLE SYSTEM ---
let particles = [];

class Particle {
    constructor(x, y, vx, vy, size, color, maxLife) {
        this.x = x;
        this.y = y;
        this.vx = vx;
        this.vy = vy;
        this.size = size;
        this.color = color;
        this.life = maxLife;
        this.maxLife = maxLife;
    }
    
    update(dt) {
        this.x += this.vx * dt;
        this.y += this.vy * dt;
        this.life -= dt;
    }
    
    draw() {
        const alpha = Math.max(0, this.life / this.maxLife);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = this.color;
        ctx.shadowColor = this.color;
        ctx.shadowBlur = this.size * 0.8;
        
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }
}

function createJumpCloud(x, y) {
    for (let i = 0; i < 8; i++) {
        const vx = (Math.random() - 0.5) * 4;
        const vy = -Math.random() * 2;
        const size = 3 + Math.random() * 5;
        const life = 15 + Math.random() * 15;
        particles.push(new Particle(x, y, vx, vy, size, 'rgba(255,255,255,0.7)', life));
    }
}

function createRunTrail(x, y) {
    const vx = -Math.random() * 1.5;
    const vy = -Math.random() * 0.5;
    const size = 2 + Math.random() * 3;
    const life = 12 + Math.random() * 12;
    particles.push(new Particle(x, y, vx, vy, size, 'rgba(124, 77, 255, 0.45)', life));
}

function createCoinSpark(x, y) {
    for (let i = 0; i < 10; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 1 + Math.random() * 3;
        const vx = Math.cos(angle) * speed;
        const vy = Math.sin(angle) * speed;
        const size = 2 + Math.random() * 3;
        const life = 15 + Math.random() * 15;
        particles.push(new Particle(x, y, vx, vy, size, '#ffca28', life));
    }
}

function createExplosion(x, y) {
    // Large explosion burst when character crashes
    for (let i = 0; i < 24; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 2 + Math.random() * 6;
        const vx = Math.cos(angle) * speed;
        const vy = Math.sin(angle) * speed;
        const size = 3 + Math.random() * 6;
        const life = 25 + Math.random() * 25;
        const color = Math.random() > 0.5 ? 'var(--color-primary)' : 'var(--color-danger)';
        particles.push(new Particle(x, y, vx, vy, size, color, life));
    }
}

function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
        particles[i].update(dt);
        if (particles[i].life <= 0) {
            particles.splice(i, 1);
        }
    }
}

// --- PARALLAX BACKGROUND DRAWING ---
let bgStars = [];
function initBackground() {
    bgStars = [];
    for (let i = 0; i < 60; i++) {
        bgStars.push({
            x: Math.random() * width,
            y: Math.random() * height * 0.7,
            size: 0.5 + Math.random() * 2,
            speedFactor: 0.05 + Math.random() * 0.15
        });
    }
}
initBackground();

function drawBackground() {
    // Draw solid dark space background
    ctx.fillStyle = '#07090e';
    ctx.fillRect(0, 0, width, height);
    
    // Draw Nebulas / Soft lights
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    
    // Purple nebula left
    let grad1 = ctx.createRadialGradient(width * 0.2, height * 0.3, 0, width * 0.2, height * 0.3, width * 0.4);
    grad1.addColorStop(0, 'rgba(124, 77, 255, 0.08)');
    grad1.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad1;
    ctx.fillRect(0, 0, width, height);
    
    // Cyan nebula right
    let grad2 = ctx.createRadialGradient(width * 0.8, height * 0.6, 0, width * 0.8, height * 0.6, width * 0.4);
    grad2.addColorStop(0, 'rgba(0, 255, 204, 0.05)');
    grad2.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad2;
    ctx.fillRect(0, 0, width, height);
    
    ctx.restore();
    
    // Draw distant parallax stars
    ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
    bgStars.forEach(star => {
        // Star position shifts based on camera scroll
        let sx = (star.x - cameraX * star.speedFactor) % width;
        if (sx < 0) sx += width;
        ctx.beginPath();
        ctx.arc(sx, star.y, star.size, 0, Math.PI * 2);
        ctx.fill();
    });
    
    // Distant city silhouette parallax
    ctx.fillStyle = 'rgba(15, 20, 32, 0.35)';
    const buildingWidth = 90;
    const spacing = 15;
    for (let i = -10; i < (width / (buildingWidth + spacing)) + 10; i++) {
        const heightMultiplier = Math.sin(i * 0.8) * 40 + 120;
        const xOffset = i * (buildingWidth + spacing);
        const bx = xOffset - (cameraX * 0.2) % (width + buildingWidth);
        ctx.fillRect(bx, height - heightMultiplier, buildingWidth, heightMultiplier);
    }
}

// --- COLLISION RESOLUTION ---
function handleCollisions() {
    player.isGrounded = false;
    
    // Loop through platforms
    for (let p of platforms) {
        // Rough horizontal alignment overlap check
        if (player.x + player.radius > p.x && player.x - player.radius < p.x + p.width) {
            
            // Check falling overlap
            const nextY = player.y + player.radius;
            // Allow tolerance margin for collision detection
            if (player.vy >= 0 && nextY >= p.y && player.y - player.radius < p.y + 12) {
                // Land player on top of platform
                player.y = p.y - player.radius;
                player.vy = 0;
                
                if (!player.isGrounded) {
                    player.isGrounded = true;
                    // Trigger landing squash (flat squish)
                    player.squishX = 1.3;
                    player.squishY = 0.7;
                    playSound('land');
                    createJumpCloud(player.x, player.y + player.radius);
                }
            }
        }
    }
    
    // Collision with Stars
    for (let s of stars) {
        if (!s.collected) {
            const dx = player.x - s.x;
            const dy = player.y - s.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            
            if (dist < player.radius + s.radius) {
                s.collected = true;
                score += 1; // +1 Point per Star catch
                playSound('coin');
                createCoinSpark(s.x, s.y);
                createFloatingText(s.x, s.y - 10, "+1");
            }
        }
    }
    
    // Collision with Obstacles (Spikes)
    for (let obs of obstacles) {
        // Simple bounding circle-rectangle collision
        const closestX = Math.max(obs.x, Math.min(player.x, obs.x + obs.width));
        const closestY = Math.max(obs.y - obs.height, Math.min(player.y, obs.y));
        
        const dx = player.x - closestX;
        const dy = player.y - closestY;
        const dist = Math.sqrt(dx * dx + dy * dy);
        
        if (dist < player.radius - 2) {
            gameOver();
        }
    }
}

// Floating Score Indicators
let floatingTexts = [];
function createFloatingText(x, y, text) {
    floatingTexts.push({
        x: x,
        y: y,
        text: text,
        alpha: 1.0,
        vy: -1.5,
        life: 40
    });
}

function updateAndDrawFloatingTexts(dt) {
    for (let i = floatingTexts.length - 1; i >= 0; i--) {
        const ft = floatingTexts[i];
        ft.y += ft.vy * dt;
        ft.alpha -= 0.02 * dt;
        ft.life -= dt;
        
        ctx.save();
        ctx.globalAlpha = Math.max(0, ft.alpha);
        ctx.fillStyle = '#ffca28';
        ctx.font = '800 0.9rem "Outfit"';
        ctx.textAlign = 'center';
        ctx.shadowColor = '#000';
        ctx.shadowBlur = 4;
        ctx.fillText(ft.text, ft.x, ft.y);
        ctx.restore();
        
        if (ft.life <= 0) {
            floatingTexts.splice(i, 1);
        }
    }
}

// --- SYSTEM LOOPS & STATE CONTROLS ---

function startGame() {
    // Initialize Web Audio API if not already active (user gesture safe)
    if (!audioCtx) {
        setupMicrophone().then(runStartGame);
    } else {
        runStartGame();
    }
}

function runStartGame() {
    startScreen.classList.remove('active');
    hud.classList.remove('hidden');
    gameOverScreen.classList.remove('active');
    
    score = 0;
    player.reset();
    initLevel();
    particles = [];
    floatingTexts = [];
    
    currentGameState = STATE.PLAYING;
    lastTime = performance.now();
    
    // Play transition sounds
    playSound('land');
}

function pauseGame() {
    if (currentGameState === STATE.PLAYING) {
        currentGameState = STATE.PAUSED;
        pauseScreen.classList.add('active');
    }
}

function resumeGame() {
    if (currentGameState === STATE.PAUSED) {
        currentGameState = STATE.PLAYING;
        pauseScreen.classList.remove('active');
        lastTime = performance.now();
    }
}

function gameOver() {
    currentGameState = STATE.GAMEOVER;
    playSound('death');
    createExplosion(player.x, player.y);
    
    // High Score Processing
    let newRecord = false;
    if (score > highScore) {
        highScore = score;
        localStorage.setItem('vox_hopper_highscore', highScore);
        newRecord = true;
    }
    
    // Update Stats on UI
    finalScoreVal.textContent = Math.round(score);
    bestScoreVal.textContent = Math.round(highScore);
    
    if (newRecord) {
        newHighScoreLabel.classList.remove('hidden');
    } else {
        newHighScoreLabel.classList.add('hidden');
    }
    
    // Animate view transition
    setTimeout(() => {
        gameOverScreen.classList.add('active');
    }, 600);
}

// Main Update loop
function updateGame(dt) {
    if (currentGameState !== STATE.PLAYING) return;
    
    player.update(dt);
    
    // Procedural level generation: generate ahead of player
    const furthestPlatform = platforms[platforms.length - 1];
    if (furthestPlatform.x < player.x + width) {
        generateNextPlatform();
    }
    
    // Delete off-screen platforms/objects
    platforms = platforms.filter(p => p.x + p.width > cameraX - 200);
    stars = stars.filter(s => s.x + s.radius > cameraX - 200);
    obstacles = obstacles.filter(obs => obs.x + obs.width > cameraX - 200);
    
    // Update camera (smooth camera scroll with slight lag behind player)
    const targetCameraX = player.x - width * 0.25;
    cameraX += (targetCameraX - cameraX) * 0.08 * dt;
    
    // Collisions
    handleCollisions();
    
    // Update stars pulse
    stars.forEach(s => s.update(dt));
    
    // Particle engine
    updateParticles(dt);
    
    // Sync score on HUD
    scoreVal.textContent = String(Math.floor(score)).padStart(4, '0');
    highScoreVal.textContent = String(Math.floor(highScore)).padStart(4, '0');
}

// Main Render loop
function drawGame() {
    ctx.clearRect(0, 0, width, height);
    
    // Draw background
    drawBackground();
    
    ctx.save();
    // Offset standard drawings by camera viewport X
    ctx.translate(-cameraX, 0);
    
    // Draw platforms
    platforms.forEach(p => p.draw());
    
    // Draw obstacles (spikes)
    obstacles.forEach(obs => obs.draw());
    
    // Draw stars
    stars.forEach(s => s.draw());
    
    // Draw particles
    particles.forEach(p => p.draw());
    
    // Draw floating score indicators
    updateAndDrawFloatingTexts(1);
    
    // Draw character
    player.draw();
    
    ctx.restore();
}

// Main Frame Loop
function gameLoop(time) {
    if (lastTime === 0) lastTime = time;
    const delta = time - lastTime;
    lastTime = time;
    
    if (currentGameState === STATE.PLAYING) {
        accumulatedTime += delta;
        // Fix physics step rate to prevent lag anomalies
        while (accumulatedTime >= targetFrameTime) {
            updateGame(1); // steps of dt = 1 (approx 16.7ms)
            accumulatedTime -= targetFrameTime;
        }
    } else if (currentGameState === STATE.GAMEOVER) {
        // Continue updating particles in background
        updateParticles(1);
    }
    
    drawGame();
    requestAnimationFrame(gameLoop);
}

// Start visual frame loop
requestAnimationFrame(gameLoop);

// --- KEY CONTROLS FOR DEBUGGING / BACKUP ---
const keys = {};
window.addEventListener('keydown', (e) => {
    keys[e.code] = true;
    
    // R to Quick restart
    if (e.code === 'KeyR' && currentGameState === STATE.GAMEOVER) {
        startGame();
    }
    // Escape or P to Pause
    if ((e.code === 'Escape' || e.code === 'KeyP') && currentGameState === STATE.PLAYING) {
        pauseGame();
    }
});
window.addEventListener('keyup', (e) => {
    keys[e.code] = false;
});

// UI Buttons Event Handlers
pauseBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    pauseGame();
});
resumeBtn.addEventListener('click', resumeGame);
restartBtn.addEventListener('click', startGame);
backToMenuBtn.addEventListener('click', () => {
    gameOverScreen.classList.remove('active');
    startScreen.classList.add('active');
    hud.classList.add('hidden');
    currentGameState = STATE.START;
});

// Sync thresholds initial position
syncThresholds('walk', walkSlider.value);
syncThresholds('jump', jumpSlider.value);
