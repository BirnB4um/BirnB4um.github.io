export const examples = [
    { score: 0.95, positive: true },
    { score: 0.87, positive: true },
    { score: 0.82, positive: false },
    { score: 0.73, positive: true },
    { score: 0.66, positive: false },
    { score: 0.59, positive: true },
    { score: 0.48, positive: false },
    { score: 0.37, positive: true },
    { score: 0.25, positive: false },
    { score: 0.12, positive: false },
];

export function confusionAtThreshold(cases, threshold) {
    const counts = { tp: 0, fp: 0, tn: 0, fn: 0 };
    for (const item of cases) {
        if (item.score >= threshold) counts[item.positive ? 'tp' : 'fp']++;
        else counts[item.positive ? 'fn' : 'tn']++;
    }
    return {
        ...counts,
        tpr: counts.tp / (counts.tp + counts.fn),
        fpr: counts.fp / (counts.fp + counts.tn),
    };
}

export function rocPoints(cases) {
    const thresholds = [...new Set(cases.map((item) => item.score))].sort((a, b) => b - a);
    return [
        { fpr: 0, tpr: 0 },
        ...thresholds.map((threshold) => confusionAtThreshold(cases, threshold)),
    ];
}

export function areaUnderCurve(points) {
    return points.slice(1).reduce((area, point, index) => {
        const previous = points[index];
        return area + (point.fpr - previous.fpr) * (point.tpr + previous.tpr) / 2;
    }, 0);
}

if (typeof document !== 'undefined') {
    const threshold = document.querySelector('#threshold');
    const points = rocPoints(examples);
    const coordinates = ({ fpr, tpr }) => `${60 + fpr * 260} ${280 - tpr * 260}`;
    document.querySelector('#roc-curve').setAttribute('d', `M ${points.map(coordinates).join(' L ')}`);
    document.querySelector('#auc').textContent = areaUnderCurve(points).toFixed(2);

    function update() {
        const value = Number(threshold.value) / 100;
        const result = confusionAtThreshold(examples, value);
        document.querySelector('#threshold-value').textContent = value.toFixed(2);
        threshold.setAttribute('aria-valuetext', value.toFixed(2));
        for (const key of ['tp', 'fp', 'tn', 'fn']) {
            document.querySelector(`#${key}`).textContent = result[key];
        }
        for (const key of ['tpr', 'fpr']) {
            document.querySelector(`#${key}`).textContent = `${Math.round(result[key] * 100)}%`;
        }
        const point = document.querySelector('#roc-point');
        point.setAttribute('cx', 60 + result.fpr * 260);
        point.setAttribute('cy', 280 - result.tpr * 260);
    }

    threshold.addEventListener('input', update);
    document.querySelectorAll('[data-threshold]').forEach((button) => {
        button.addEventListener('click', () => {
            threshold.value = button.dataset.threshold;
            update();
        });
    });
    update();
    document.querySelector('.roc-demo').hidden = false;
}
