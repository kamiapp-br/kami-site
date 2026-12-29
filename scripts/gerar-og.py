"""Gera os cards Open Graph do kami-site em public/og/.

Gera:
- public/og/kami-site.png: card padrão da home;
- public/og/tutoriais.png: índice de tutoriais;
- public/og/tutoriais/<slug>.png: um card por tutorial de shared/content/tutorials/pt-br/;
- public/og/macro.png: macro público.

Uso: python scripts/gerar-og.py
"""

import re
import shutil
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

RAIZ = Path(__file__).resolve().parent.parent
FONTES = RAIZ / 'public' / 'fonts'
OG_DIR = RAIZ / 'public' / 'og'
SAIDA = OG_DIR / 'kami-site.png'
TUTORIAIS_DIR = RAIZ / 'shared' / 'content' / 'tutorials' / 'pt-br'

LARGURA = 1200
ALTURA = 630
MARGEM = 96
FUNDO = (5, 7, 10)
GRADE = (12, 17, 25)
LINHA = (19, 26, 38)
TEXTO = (244, 246, 250)
SUAVE = (154, 164, 178)
AZUL = (47, 143, 255)

LARGURA_CONTEUDO = LARGURA - MARGEM * 2


def fonte(nome: str, tamanho: int) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(str(FONTES / nome), tamanho)


def desenhar_fundo(imagem: Image.Image) -> None:
    desenho = ImageDraw.Draw(imagem)
    desenho.rectangle((0, 0, LARGURA, ALTURA), fill=FUNDO)

    for x in range(0, LARGURA, 60):
        desenho.line((x, 0, x, ALTURA), fill=GRADE)
    for y in range(0, ALTURA, 60):
        desenho.line((0, y, LARGURA, y), fill=GRADE)

    desenho.rectangle((0, 0, LARGURA, 3), fill=AZUL)


def desenhar_marca(
    imagem: Image.Image, desenho: ImageDraw.ImageDraw, subtitulo: str = 'FICHAS E DADOS PARA RPG'
) -> None:
    logo = Image.open(RAIZ / 'public' / 'marca' / 'logo-256.webp').convert('RGBA')
    logo = logo.resize((72, 72), Image.Resampling.LANCZOS)
    imagem.alpha_composite(logo, (MARGEM, 60))

    desenho.text(
        (MARGEM + 100, 104),
        'KAMI',
        font=fonte('Oswald-SemiBold.ttf', 46),
        fill=TEXTO,
        anchor='ls'
    )
    desenho.text(
        (MARGEM + 100, 134),
        subtitulo,
        font=fonte('FiraCode-Regular.ttf', 15),
        fill=AZUL,
        anchor='ls'
    )


def desenhar_conteudo(desenho: ImageDraw.ImageDraw) -> None:
    desenho.rectangle((MARGEM, 214, MARGEM + 96, 217), fill=AZUL)

    titulo = fonte('Oswald-Bold.ttf', 104)
    desenho.text((MARGEM, 330), 'FICHAS DO SEU JEITO.', font=titulo, fill=TEXTO, anchor='ls')
    desenho.text((MARGEM, 436), 'DADOS NA HORA.', font=titulo, fill=TEXTO, anchor='ls')

    desenho.text(
        (MARGEM, 496),
        'Fichas personalizáveis, rolagem de dados e ficha ao vivo no Discord.',
        font=fonte('Barlow-Regular.ttf', 29),
        fill=SUAVE,
        anchor='ls'
    )


def desenhar_rodape(
    desenho: ImageDraw.ImageDraw,
    esquerda: str = 'kamiapp.com.br',
    direita: str = 'GRATUITO / PT-BR / EN-US'
) -> None:
    desenho.line((MARGEM, 548, LARGURA - MARGEM, 548), fill=LINHA)

    rodape = fonte('FiraCode-Regular.ttf', 16)
    desenho.text((MARGEM, 586), esquerda, font=rodape, fill=SUAVE, anchor='ls')
    desenho.text((LARGURA - MARGEM, 586), direita, font=rodape, fill=SUAVE, anchor='rs')


def quebrar_texto(texto: str, desenho: ImageDraw.ImageDraw, fonte_texto: ImageFont.FreeTypeFont) -> list[str]:
    linhas: list[str] = []
    atual = ''

    for palavra in texto.split():
        candidato = f'{atual} {palavra}'.strip()
        if desenho.textlength(candidato, font=fonte_texto) <= LARGURA_CONTEUDO or not atual:
            atual = candidato
        else:
            linhas.append(atual)
            atual = palavra

    if atual:
        linhas.append(atual)

    return linhas


def limitar_linhas(
    linhas: list[str],
    max_linhas: int,
    desenho: ImageDraw.ImageDraw,
    fonte_texto: ImageFont.FreeTypeFont
) -> list[str]:
    if len(linhas) <= max_linhas:
        return linhas

    resultado = linhas[: max_linhas - 1]
    resto = ' '.join(linhas[max_linhas - 1 :])

    while desenho.textlength(resto, font=fonte_texto) > LARGURA_CONTEUDO and len(resto) > 1:
        resto = resto[:-2] + '…'

    resultado.append(resto)
    return resultado


def ajustar_titulo(desenho: ImageDraw.ImageDraw, texto: str) -> tuple[ImageFont.FreeTypeFont, list[str]]:
    for tamanho in (88, 80, 76, 72, 68, 64, 60):
        fonte_titulo = fonte('Oswald-Bold.ttf', tamanho)
        linhas = quebrar_texto(texto, desenho, fonte_titulo)
        if len(linhas) <= 2:
            return fonte_titulo, linhas

    fonte_titulo = fonte('Oswald-Bold.ttf', 56)
    return fonte_titulo, limitar_linhas(quebrar_texto(texto, desenho, fonte_titulo), 3, desenho, fonte_titulo)


def card_home() -> Image.Image:
    imagem = Image.new('RGBA', (LARGURA, ALTURA), (0, 0, 0, 0))
    desenhar_fundo(imagem)
    desenho = ImageDraw.Draw(imagem)
    desenhar_marca(imagem, desenho)
    desenhar_conteudo(desenho)
    desenhar_rodape(desenho)
    return imagem


def card_tutoriais_indice(total: int) -> Image.Image:
    imagem = Image.new('RGBA', (LARGURA, ALTURA), (0, 0, 0, 0))
    desenhar_fundo(imagem)
    desenho = ImageDraw.Draw(imagem)
    desenhar_marca(imagem, desenho, 'TUTORIAIS')

    desenho.rectangle((MARGEM, 214, MARGEM + 96, 217), fill=AZUL)
    desenho.text(
        (MARGEM, 340),
        'TUTORIAIS.',
        font=fonte('Oswald-Bold.ttf', 104),
        fill=TEXTO,
        anchor='ls'
    )
    desenho.text(
        (MARGEM, 440),
        'Guias práticos para usar o Kami:',
        font=fonte('Barlow-Regular.ttf', 31),
        fill=SUAVE,
        anchor='ls'
    )
    desenho.text(
        (MARGEM, 482),
        'conta, fichas, macros, Discord e suporte.',
        font=fonte('Barlow-Regular.ttf', 31),
        fill=SUAVE,
        anchor='ls'
    )

    desenhar_rodape(
        desenho,
        'kamiapp.com.br/tutoriais',
        f'{total:02d} ARTIGOS / PT-BR'
    )
    return imagem


def card_tutorial(tutorial: dict[str, object], indice: int, total: int) -> Image.Image:
    imagem = Image.new('RGBA', (LARGURA, ALTURA), (0, 0, 0, 0))
    desenhar_fundo(imagem)
    desenho = ImageDraw.Draw(imagem)
    desenhar_marca(imagem, desenho, 'TUTORIAIS')

    desenho.rectangle((MARGEM, 196, MARGEM + 96, 199), fill=AZUL)
    desenho.text(
        (MARGEM, 236),
        f'TUTORIAL {indice:02d} / {total:02d}',
        font=fonte('FiraCode-Regular.ttf', 16),
        fill=AZUL,
        anchor='ls'
    )

    titulo = str(tutorial['title']).upper()
    resumo = str(tutorial['summary'])
    fonte_titulo, linhas = ajustar_titulo(desenho, titulo)
    tamanho = fonte_titulo.size
    topo = 262

    for numero, linha in enumerate(linhas):
        desenho.text(
            (MARGEM, topo + tamanho + numero * (tamanho + 8)),
            linha,
            font=fonte_titulo,
            fill=TEXTO,
            anchor='ls'
        )

    fim_titulo = topo + tamanho + (len(linhas) - 1) * (tamanho + 8)
    fonte_resumo = fonte('Barlow-Regular.ttf', 27)
    linhas_resumo = limitar_linhas(quebrar_texto(resumo, desenho, fonte_resumo), 2, desenho, fonte_resumo)
    base_resumo = fim_titulo + 46

    for numero, linha in enumerate(linhas_resumo):
        desenho.text(
            (MARGEM, base_resumo + numero * 34),
            linha,
            font=fonte_resumo,
            fill=SUAVE,
            anchor='ls'
        )

    desenhar_rodape(
        desenho,
        f"kamiapp.com.br/tutoriais/{tutorial['slug']}",
        f"GUIA PRÁTICO / {tutorial['readingMinutes']} MIN"
    )
    return imagem


def card_macro() -> Image.Image:
    imagem = Image.new('RGBA', (LARGURA, ALTURA), (0, 0, 0, 0))
    desenhar_fundo(imagem)
    desenho = ImageDraw.Draw(imagem)
    desenhar_marca(imagem, desenho, 'MACROS E DADOS PARA RPG')

    desenho.rectangle((MARGEM, 214, MARGEM + 96, 217), fill=AZUL)
    desenho.text(
        (MARGEM, 340),
        'MACROS.',
        font=fonte('Oswald-Bold.ttf', 104),
        fill=TEXTO,
        anchor='ls'
    )
    desenho.text(
        (MARGEM, 440),
        'Monte botões de dados e use na ficha,',
        font=fonte('Barlow-Regular.ttf', 31),
        fill=SUAVE,
        anchor='ls'
    )
    desenho.text(
        (MARGEM, 482),
        'no Discord ou pelo link público.',
        font=fonte('Barlow-Regular.ttf', 31),
        fill=SUAVE,
        anchor='ls'
    )

    desenhar_rodape(
        desenho,
        'kamiapp.com.br/macro',
        'GRATUITO / PT-BR / EN-US'
    )
    return imagem


def campo_texto(corpo: str, nome: str) -> str:
    match = re.search(rf"^\s{{4}}{nome}: '((?:[^'\\]|\\.)*)',\s*$", corpo, re.MULTILINE)
    if not match:
        raise ValueError(f'Campo {nome} não encontrado no tutorial')
    return match.group(1).replace("\\'", "'").replace('\\\\', '\\')


def ler_tutoriais() -> list[dict[str, object]]:
    indice = (TUTORIAIS_DIR / 'index.ts').read_text(encoding='utf-8')
    ordem = re.findall(r"from '\./([^']+)\.tutorial'", indice)
    tutoriais: list[dict[str, object]] = []

    for nome in ordem:
        conteudo = (TUTORIAIS_DIR / f'{nome}.tutorial.ts').read_text(encoding='utf-8')
        inicio = conteudo.find(': Tutorial = {')
        if inicio < 0:
            raise ValueError(f'Objeto Tutorial não encontrado em {nome}.tutorial.ts')
        corpo = conteudo[inicio:]
        minutos = re.search(r'^\s{4}readingMinutes: (\d+),', corpo, re.MULTILINE)

        tutoriais.append(
            {
                'slug': campo_texto(corpo, 'slug'),
                'title': campo_texto(corpo, 'title'),
                'summary': campo_texto(corpo, 'summary'),
                'readingMinutes': int(minutos.group(1)) if minutos else 0
            }
        )

    return tutoriais


def salvar(imagem: Image.Image, destino: Path) -> None:
    destino.parent.mkdir(parents=True, exist_ok=True)
    imagem.convert('RGB').save(destino, 'PNG', optimize=True)
    print(f'{destino.relative_to(RAIZ)}: {LARGURA}x{ALTURA}, {destino.stat().st_size / 1024:.1f} KB')


def main() -> None:
    salvar(card_home(), SAIDA)

    tutoriais = ler_tutoriais()
    tutoriais_dir = OG_DIR / 'tutoriais'
    if tutoriais_dir.exists():
        shutil.rmtree(tutoriais_dir)

    salvar(card_tutoriais_indice(len(tutoriais)), OG_DIR / 'tutoriais.png')
    for indice, tutorial in enumerate(tutoriais, start=1):
        salvar(card_tutorial(tutorial, indice, len(tutoriais)), tutoriais_dir / f"{tutorial['slug']}.png")

    salvar(card_macro(), OG_DIR / 'macro.png')


if __name__ == '__main__':
    main()
