#!/usr/bin/env python3
"""ゲームで使う文字だけを含むフォント（woff2）を作る。

ネットがなくても文字が正しく表示されるよう、Noto Sans JP / Noto Serif JP から
ソースコード中に出てくる文字（＋かな・英数字・記号）だけを取り出して fonts/ に置く。

使い方:
  pip install fonttools brotli
  python3 tools/build-fonts.py <Noto の OTF があるフォルダ>
    必要なファイル: NotoSansJP-Medium.otf, NotoSansJP-Bold.otf, NotoSansJP-Black.otf, NotoSerifJP-Black.otf
    入手先: https://github.com/notofonts/noto-cjk （Sans/SubsetOTF/JP, Serif/SubsetOTF/JP）
画面の文言を増やしたら、もう一度実行してください。
"""
import pathlib
import sys

from fontTools import subset

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC_DIR = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '.')

FONTS = [
    ('NotoSansJP-Medium.otf', 'noto-sans-jp-500.woff2', 'Noto Sans JP', 500),
    ('NotoSansJP-Bold.otf', 'noto-sans-jp-700.woff2', 'Noto Sans JP', 700),
    ('NotoSansJP-Black.otf', 'noto-sans-jp-900.woff2', 'Noto Sans JP', 900),
    ('NotoSerifJP-Black.otf', 'noto-serif-jp-900.woff2', 'Noto Serif JP', 900),
]


def collect_text():
    chars = set()
    for pattern in ('index.html', 'css/*.css', 'js/**/*.js'):
        for f in ROOT.glob(pattern):
            chars.update(f.read_text(encoding='utf-8'))
    # 基本の文字は常に入れておく
    chars.update(chr(c) for c in range(0x20, 0x7F))  # ASCII
    chars.update(chr(c) for c in range(0x3000, 0x3040))  # 和文記号
    chars.update(chr(c) for c in range(0x3041, 0x3097))  # ひらがな
    chars.update(chr(c) for c in range(0x30A0, 0x3100))  # カタカナ
    chars.update(chr(c) for c in range(0xFF01, 0xFF5F))  # 全角英数・記号
    chars.update('一二三四五六七八九十百千萬万伍東南西北白發中')
    return ''.join(sorted(c for c in chars if c >= ' '))


def main():
    text = collect_text()
    out_dir = ROOT / 'fonts'
    out_dir.mkdir(exist_ok=True)
    css = ['/* tools/build-fonts.py で生成（手で編集しない） */']
    for src, dst, family, weight in FONTS:
        opts = subset.Options()
        opts.flavor = 'woff2'
        opts.layout_features = ['*']
        opts.name_IDs = ['*']
        font = subset.load_font(str(SRC_DIR / src), opts)
        sub = subset.Subsetter(opts)
        sub.populate(text=text)
        sub.subset(font)
        subset.save_font(font, str(out_dir / dst), opts)
        css.append(
            f"@font-face {{ font-family: '{family}'; font-style: normal; font-weight: {weight}; "
            f"font-display: block; src: url('{dst}') format('woff2'); }}"
        )
        print(f'{dst}: {(out_dir / dst).stat().st_size // 1024} KB')
    (out_dir / 'fonts.css').write_text('\n'.join(css) + '\n', encoding='utf-8')
    print(f'{len(text)} 文字')


if __name__ == '__main__':
    main()
