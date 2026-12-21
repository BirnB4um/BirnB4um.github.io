const blobs = [
    { x: 0.08, y: 0.18, radius: 0.15, phase: 0.0, speed: 0.7 },
    { x: 0.27, y: 0.52, radius: 0.16, phase: 1.3, speed: 0.9 },
    { x: 0.43, y: 0.82, radius: 0.13, phase: 2.5, speed: 0.8 },
    { x: 0.59, y: 0.25, radius: 0.17, phase: 3.8, speed: 0.65 },
    { x: 0.77, y: 0.62, radius: 0.14, phase: 5.1, speed: 0.85 },
    { x: 0.93, y: 0.14, radius: 0.13, phase: 1.9, speed: 0.75 },
    { x: 0.12, y: 0.85, radius: 0.12, phase: 4.4, speed: 0.95 },
    { x: 0.88, y: 0.88, radius: 0.15, phase: 0.8, speed: 0.6 },
];

export function createBayerMatrix(size) {
    if (!Number.isInteger(size) || size < 2 || size > 16 || (size & (size - 1)) !== 0) {
        throw new RangeError('The Bayer matrix size must be 2, 4, 8, or 16.');
    }

    let matrix = [[0]];
    while (matrix.length < size) {
        const top = matrix.map((row) => [
            ...row.map((value) => value * 4),
            ...row.map((value) => value * 4 + 2),
        ]);
        const bottom = matrix.map((row) => [
            ...row.map((value) => value * 4 + 3),
            ...row.map((value) => value * 4 + 1),
        ]);
        matrix = [...top, ...bottom];
    }
    return matrix.flat();
}

function readSettings(canvas) {
    const styles = getComputedStyle(canvas);
    const size = styles.getPropertyValue('--pixel-size').trim();
    if (!/^(?:\d+|\d*\.\d+)px$/.test(size) || Number.parseFloat(size) <= 0) {
        throw new Error('--pixel-size must be a positive number of CSS pixels.');
    }

    function readNumber(name, min, max, integer = false) {
        const raw = styles.getPropertyValue(name).trim();
        const value = Number(raw);
        if (raw === '' || !Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) {
            throw new Error(`${name} must be ${integer ? 'an integer' : 'a number'} between ${min} and ${max}.`);
        }
        return value;
    }

    const endpoints = ['--dither-start', '--dither-end'].map((name) => {
        const color = styles.getPropertyValue(name).trim();
        if (!/^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(color)) {
            throw new Error(`${name} must be a three- or six-digit hex color.`);
        }
        const hex = color.length === 4
            ? [...color.slice(1)].map((digit) => digit + digit).join('')
            : color.slice(1);
        return [0, 2, 4].map((offset) => Number.parseInt(hex.slice(offset, offset + 2), 16));
    });
    const count = readNumber('--dither-colors', 2, 32, true);
    const colors = Array.from({ length: count }, (_, index) =>
        endpoints[0].map((start, channel) =>
            Math.round(start + (endpoints[1][channel] - start) * index / (count - 1)),
        ),
    );
    const matrixSize = readNumber('--dither-matrix-size', 2, 16, true);
    return {
        pixelSize: Number.parseFloat(size),
        colors,
        matrixSize,
        thresholds: createBayerMatrix(matrixSize).map((value) => value / (matrixSize * matrixSize) - 0.5),
        strength: readNumber('--dither-strength', 0, 1),
        speed: readNumber('--dither-speed', 0, 5),
        radius: readNumber('--dither-radius', 0.1, 10),
        blobCount: readNumber('--lava-blobs', 1, blobs.length, true),
    };
}

export function createDitherBackground(canvas) {
    const context = canvas.getContext('2d', { alpha: false });
    const pixels = document.createElement('canvas');
    const pixelContext = pixels.getContext('2d', { alpha: false });
    if (!context || !pixelContext) {
        throw new Error('Canvas 2D is not available for the dither background.');
    }

    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const root = document.documentElement;
    let animationEnabled = root.dataset.ditherAnimation !== 'off';
    let settings = readSettings(canvas);
    let image;
    let columns = 0;
    let rows = 0;
    let frame = 0;
    let elapsed = 0;
    let lastTime;

    function draw(time) {
        frame = 0;
        const animated = animationEnabled && !motion.matches && settings.speed > 0;
        if (animated && lastTime !== undefined) {
            elapsed += Math.min((time - lastTime) / 1000, 0.05);
        }
        lastTime = animated ? time : undefined;

        const bounds = canvas.getBoundingClientRect();
        if (bounds.width > 0 && bounds.height > 0) {
            const ratio = window.devicePixelRatio;
            const width = Math.max(1, Math.round(bounds.width * ratio));
            const height = Math.max(1, Math.round(bounds.height * ratio));
            const nextColumns = Math.ceil(bounds.width / settings.pixelSize);
            const nextRows = Math.ceil(bounds.height / settings.pixelSize);

            if (canvas.width !== width || canvas.height !== height) {
                canvas.width = width;
                canvas.height = height;
            }
            if (columns !== nextColumns || rows !== nextRows) {
                columns = nextColumns;
                rows = nextRows;
                pixels.width = columns;
                pixels.height = rows;
                image = pixelContext.createImageData(columns, rows);
            }

            const shortSide = Math.min(bounds.width, bounds.height);
            const scaleX = bounds.width / shortSide;
            const scaleY = bounds.height / shortSide;
            const stepX = scaleX / columns;
            const stepY = scaleY / rows;
            const activeBlobs = blobs.slice(0, settings.blobCount).map((blob) => {
                const time = elapsed * settings.speed * blob.speed;
                const radius = blob.radius * settings.radius;
                return {
                    x: (blob.x + 0.06 * Math.sin(time + blob.phase)) * scaleX,
                    y: (blob.y + 0.17 * Math.sin(time * 0.8 + blob.phase * 1.7)) * scaleY,
                    radiusSquared: radius * radius,
                };
            });
            const data = image.data;
            const { colors, matrixSize, strength, thresholds } = settings;
            for (let y = 0; y < rows; y++) {
                const py = (y + 0.5) * stepY;
                const thresholdRow = (y % matrixSize) * matrixSize;
                for (let x = 0; x < columns; x++) {
                    const px = (x + 0.5) * stepX;
                    let field = 0;
                    for (const blob of activeBlobs) {
                        const dx = px - blob.x;
                        const dy = py - blob.y;
                        field += blob.radiusSquared / (dx * dx + dy * dy + blob.radiusSquared * 0.16);
                    }
                    const value = Math.max(0, Math.min(1, (field - 0.28) / 2)) * (colors.length - 1);
                    const threshold = thresholds[thresholdRow + x % matrixSize];
                    const colorIndex = Math.max(0, Math.min(colors.length - 1,
                        Math.floor(value + 0.5 + threshold * strength)));
                    const color = colors[colorIndex];
                    const offset = (y * columns + x) * 4;
                    data[offset] = color[0];
                    data[offset + 1] = color[1];
                    data[offset + 2] = color[2];
                    data[offset + 3] = 255;
                }
            }

            pixelContext.putImageData(image, 0, 0);
            context.imageSmoothingEnabled = false;
            context.drawImage(
                pixels, 0, 0,
                Math.round(columns * settings.pixelSize * ratio),
                Math.round(rows * settings.pixelSize * ratio),
            );
        }

        if (animated) {
            frame = requestAnimationFrame(draw);
        }
    }

    function schedule() {
        if (!frame) {
            frame = requestAnimationFrame(draw);
        }
    }

    function updateSettings() {
        settings = readSettings(canvas);
        const shouldAnimate = root.dataset.ditherAnimation !== 'off';
        if (animationEnabled && !shouldAnimate) {
            cancelAnimationFrame(frame);
            frame = 0;
        }
        animationEnabled = shouldAnimate;
        if (!animationEnabled) {
            lastTime = undefined;
        }
        schedule();
    }

    const resizeObserver = new ResizeObserver(updateSettings);
    resizeObserver.observe(canvas);
    const settingsObserver = new MutationObserver(updateSettings);
    settingsObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['data-theme', 'data-dither-animation', 'class', 'style'],
    });
    settingsObserver.observe(canvas, {
        attributes: true,
        attributeFilter: ['class', 'style'],
    });
    settingsObserver.observe(document.head, {
        attributes: true,
        attributeFilter: ['href', 'media'],
        childList: true,
        characterData: true,
        subtree: true,
    });
    motion.addEventListener('change', schedule);
    schedule();

    return () => {
        cancelAnimationFrame(frame);
        resizeObserver.disconnect();
        settingsObserver.disconnect();
        motion.removeEventListener('change', schedule);
    };
}
