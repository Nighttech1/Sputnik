import 'package:flutter/material.dart';
import 'package:web/web.dart' as web;

/// Iframe календаря для Flutter Web
Widget buildCalendarIframe(String embedUrl) {
  return HtmlElementView.fromTagName(
    tagName: 'iframe',
    onElementCreated: (element) {
      final iframe = element as web.HTMLIFrameElement;
      // COEP credentialless на странице блокирует iframe без CORP; атрибут credentialless
      // загружает iframe в анонимном контексте и снимает блокировку (Chrome 110+).
      iframe.setAttribute('credentialless', '');
      iframe.src = embedUrl;
      iframe.style.border = 'none';
      iframe.style.width = '100%';
      iframe.style.height = '100%';
    },
  );
}
