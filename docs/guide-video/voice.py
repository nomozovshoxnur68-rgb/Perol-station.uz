"""Video qo'llanma ovozi: o'zbekcha matnni kirillga o'girib, Silero (MIT) modeli bilan o'qiydi.
Ishlatish: python voice.py <model.pt> <matnlar.json> — json: [{"text": "...", "out": "....wav"}]"""
import json
import re
import sys
import wave

import torch

ONES = ['', 'бир', 'икки', 'уч', 'тўрт', 'беш', 'олти', 'етти', 'саккиз', 'тўққиз']
TENS = ['', 'ўн', 'йигирма', 'ўттиз', 'қирқ', 'эллик', 'олтмиш', 'етмиш', 'саксон', 'тўқсон']
# Harflab yoki boshqacha o'qiladigan so'zlar
WORDS = [
    (r'\bAI-(\d+)', r'аи \1'), (r'\bAI\b', 'эй ай'), (r'\bQR\b', 'кю ар'), (r'\bPDF\b', 'пи ди эф'),
    (r'\bExcel\b', 'эксел'), (r'\bemail', 'имейл'), (r'\bSTIR\b', 'стир'), (r'\bZ-hisobot', 'зет ҳисобот'),
    (r'\bUzcard\b', 'узкард'), (r'\bHumo\b', 'ҳумо'), (r'\bVisa\b', 'виза'), (r'\bClick\b', 'клик'),
    (r'\bmillimetr', 'миллиметр'),
]
PAIRS = [
    ("yo'", 'йў'), ("o'", 'ў'), ("g'", 'ғ'), ('sh', 'ш'), ('ch', 'ч'), ('yo', 'ё'), ('yu', 'ю'),
    ('ya', 'я'), ('ye', 'е'),
]
ABC = dict(zip("abdefghijklmnopqrstuvxyzcw'", 'абдефгҳижклмнопқрстувхйзцвъ'))


def number(n):
    if n >= 1000:
        head = '' if n // 1000 == 1 else number(n // 1000) + ' '
        return (head + 'минг ' + number(n % 1000)).strip()
    parts = [ONES[n // 100] + ' юз' if n >= 100 else '', TENS[n // 10 % 10], ONES[n % 10]]
    return ' '.join(p for p in parts if p)


def cyrillic(text):
    text = re.sub('[ʻʼ‘’`]', "'", text)
    for pattern, spoken in WORDS:
        text = re.sub(pattern, spoken, text)
    text = re.sub(r'\d[\d ]*\d|\d', lambda m: number(int(m.group().replace(' ', ''))), text)
    text = text.lower().replace(' — ', ', ').replace('—', ',').replace(':', ',').replace(';', ',')
    for a, b in PAIRS:
        text = text.replace(a, b)
    # So'z boshida va unlidan keyin "e" — "э"
    text = re.sub(r"(^|[^a-zа-яёўғқҳ'-])e", r'\1э', text)
    text = re.sub(r'([aiouаоуиўэяюё])e', r'\1э', text)
    return ''.join(ABC.get(ch, ch) for ch in text)


def main():
    torch.set_num_threads(2)
    model = torch.package.PackageImporter(sys.argv[1]).load_pickle('tts_models', 'model')
    with open(sys.argv[2], encoding='utf-8') as file:
        jobs = json.load(file)
    for job in jobs:
        audio = model.apply_tts(text=cyrillic(job['text']), speaker='uzb_saida', sample_rate=48000)
        audio = audio * (0.89 / max(float(audio.abs().max()), 0.01))
        with wave.open(job['out'], 'wb') as out:
            out.setnchannels(1)
            out.setsampwidth(2)
            out.setframerate(48000)
            out.writeframes((audio.clamp(-1, 1) * 32767).short().numpy().tobytes())
    print(f'{len(jobs)} ta matn oʻqildi'.encode('ascii', 'replace').decode())


if __name__ == '__main__':
    main()
