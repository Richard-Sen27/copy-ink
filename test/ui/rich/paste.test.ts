// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { insertLines, openState } from '../../../src/ui/fields/rich/edit.js'
import { readHtml, readPlain } from '../../../src/ui/fields/rich/paste.js'
import { parseDoc } from '../../../src/ui/fields/rich/parse.js'
import { serialise } from '../../../src/ui/fields/rich/serialise.js'

const markdown = (lines: ReturnType<typeof readHtml>): string => serialise(insertLines(openState(parseDoc('')!), lines).doc).markdown
const paste = (html: string): string => markdown(readHtml(html))

describe('pasted formatting', () => {
  it('from Google Docs', () => {
    expect(
      paste(
        '<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1"><h1 dir="ltr"><span style="font-weight:400">Title</span></h1>' +
          '<p><span style="font-weight:400;font-style:normal">Plain </span><span style="font-weight:700">bold</span><span style="font-style:italic"> slanted</span></p>' +
          '<ul><li><p><span>a</span></p></li><ul><li><p>b</p></li></ul></ul></b>',
      ),
    ).toBe('## Title\n\nPlain **bold** *slanted*\n\n- a\n  - b')
  })

  it('from Word', () => {
    const item = (level: number, bullet: string, words: string): string =>
      `<p class=MsoListParagraph style='text-indent:-18.0pt;mso-list:l0 level${level} lfo1'><![if !supportLists]><span style='mso-list:Ignore'>${bullet}<span>&nbsp;&nbsp;</span></span><![endif]>${words}<o:p></o:p></p>`
    expect(
      paste(`<html><head><style>p{color:red}</style></head><body><!--StartFragment--><p class=MsoNormal><b>Hello</b>\nworld<o:p></o:p></p>${item(1, '·', 'one')}${item(2, 'o', 'two')}${item(1, '1.', 'three')}<!--EndFragment--></body></html>`),
    ).toBe('**Hello** world\n\n- one\n  - two\n\n1. three')
  })

  it('from web pages, without anything that runs or loads', () => {
    expect(
      paste(
        '<div><script>alert(1)</script><style>a{}</style><p onclick="x()">Go <a href="javascript:alert(1)">there</a> or <a href="https://example.com/?a=1">here</a></p><img src="x" onerror="alert(1)"><svg><text>no</text></svg></div>',
      ),
    ).toBe('Go there or [here](https://example.com/?a=1)')
  })

  it('with quotes, breaks, code and tables', () => {
    expect(paste('<blockquote><p>a</p><p>b</p></blockquote><p>c<br>d <code>e*</code></p>')).toBe('> a\n>\n> b\n\nc\\\nd `e*`')
    expect(paste('<table><tr><th>a</th><th>b</th></tr><tr><td><p>c</p><p>d</p></td></tr></table>')).toBe('| a | b |\n| --- | --- |\n| c d |  |')
  })
})

it('makes a paragraph of every plain line, and formats none of it', () => {
  expect(markdown(readPlain('# a\r\n\r\n*b*\n'))).toBe('\\# a\n\n\\*b\\*')
})
