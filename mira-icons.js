/* MIRA · iconos propios por módulo (duotono: trazo en color de texto, relleno en el color del módulo) */
(function () {
  "use strict";
  function s(body) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="mira-ico">' + body + "</svg>"; }
  var F = ' fill="var(--mod, currentColor)" fill-opacity=".38"';
  window.MIRA_ICONS = {
    "dropdown-infomira": s('<path' + F + ' d="M12 13.5C6.2 10.2 4.5 7.6 4.5 5.9a3.4 3.4 0 0 1 7.5-.9 3.4 3.4 0 0 1 7.5.9c0 1.7-1.7 4.3-7.5 7.6Z"/><circle cx="5" cy="19" r="1.8"/><circle cx="19" cy="19" r="1.8"/><circle cx="12" cy="20" r="1.4"/><path d="M6.4 17.8 9.6 14.8M17.6 17.8l-3.200-3M12 18.6v-3.200"/>'),
    "dropdown-base-datos-general": s('<ellipse cx="12" cy="6" rx="7.5" ry="3"' + F + '/><path d="M4.5 6v12c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3V6M4.5 12c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3"/>'),
    "dropdown-testigos": s('<path' + F + ' d="M12 3 19 6v5.5c0 4.4-2.9 8-7 9.5-4.1-1.5-7-5.1-7-9.5V6Z"/><path d="m8.8 12 2.3 2.3 4.200-4.6"/>'),
    "dropdown-puestos": s('<rect x="4" y="11" width="16" height="9.5" rx="2"' + F + '/><path d="M9 14.5h6"/><path d="M8.5 11V4.5h7V11"/><path d="m10.5 8 1 1 2-2.200"/>'),
    "dropdown-barrios-puestos": s('<path' + F + ' d="M3 21V10.5l5-3.8 5 3.8V21Z"/><path d="M13 21v-8l8 2.8V21M6.5 21v-4.5h3V21M3 21h18"/>'),
    "dropdown-actividades": s('<rect x="5" y="4.5" width="14" height="16.5" rx="2.5"' + F + '/><path d="M9 3h6v3.5H9zM8.5 11.5l1.3 1.3 2.200-2.4M8.5 16.5l1.3 1.3 2.200-2.4M14 12h2.5M14 17h2.5"/>'),
    "dropdown-concejal": s('<path' + F + ' d="m3 9.5 9-5.5 9 5.5Z"/><path d="M5.5 9.5V18M9.8 9.5V18M14.200 9.5V18M18.5 9.5V18M3 21h18M4 18h16"/>'),
    "dropdown-pqrs-admin": s('<path' + F + ' d="M4 5.5h16V16H10l-4.5 4v-4H4Z"/><path d="M12 8.5v3M12 13.6v.1"/>'),
    "admin-permissions": s('<path' + F + ' d="M12 3 19 6v5.5c0 4.4-2.9 8-7 9.5-4.1-1.5-7-5.1-7-9.5V6Z"/><circle cx="12" cy="10.5" r="2"/><path d="M12 12.5v3.5M12 14.5h1.8"/>'),
    "mobile-map": s('<path' + F + ' d="m9 4-6 2v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>')
  };
  window.MIRA_MODCOLOR = {
    "dropdown-infomira": "#FF7A9C", "dropdown-base-datos-general": "#4CC9F0", "dropdown-testigos": "#FFB547",
    "dropdown-puestos": "#9A8BFF", "dropdown-barrios-puestos": "#2DD4A8", "dropdown-actividades": "#FF8A4C",
    "dropdown-concejal": "#5C86FF", "dropdown-pqrs-admin": "#A3E635", "admin-permissions": "#CBD5E1", "mobile-map": "#F472B6"
  };
})();
