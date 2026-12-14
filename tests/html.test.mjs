import test from 'node:test';
import assert from 'node:assert/strict';
import { escapeHtml } from '../js/utils/html.js';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

test('contenido almacenado no puede abrir etiquetas o salir de atributos', () => {
    assert.equal(escapeHtml('<img src=x onerror="alert(1)">'), '&lt;img src=x onerror=&quot;alert(1)&quot;&gt;');
    assert.equal(escapeHtml("' &"), '&#39; &amp;');
});
test('nulos y números se muestran como texto seguro', () => {
    assert.equal(escapeHtml(null), '');
    assert.equal(escapeHtml(12.5), '12.5');
    assert.equal(escapeHtml('Harina & azúcar'), 'Harina &amp; azúcar');
});

test('callback de recuperación recibido en login conserva el token y abre restablecer', () => {
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    const script = html.match(/<script>\s*([\s\S]*?)<\/script>/)?.[1];
    assert.ok(script);
    for (const address of [
        'https://inventario.example/#access_token=abc&refresh_token=def&type=recovery',
        'https://inventario.example/index.html?token_hash=abc&type=recovery',
    ]) {
        let destination;
        const url = new URL(address);
        runInNewContext(script, {
            URL, URLSearchParams,
            window: { location: { href: address, hash: url.hash, search: url.search, replace(value) { destination = value; } } },
        });
        assert.equal(destination, new URL(`restablecer.html${url.search}${url.hash}`, address).href);
    }
});
