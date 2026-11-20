import 'package:flutter/material.dart';

import 'calendar_iframe_stub.dart'
    if (dart.library.js_interop) 'calendar_iframe_web.dart' as impl;

Widget buildCalendarIframe(String embedUrl) => impl.buildCalendarIframe(embedUrl);
