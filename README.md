# NetForge · Simulador de redes

Videojuego web para aprender redes desde cero: **enciende** los equipos, **conecta** cada cable en su puerto y **configúralos** por consola, como en la vida real.

▶️ **Jugar:** https://melvinfranco99.github.io/netforge-simulador-redes/

## Qué incluye
- **Equipos:** PCs, portátiles, teléfonos IP (PoE), smartphones, tablets, impresoras, puntos de acceso Wi-Fi, switches de acceso 24p PoE, switch core capa 3, routers ISR, firewall ASA, servidores (web, DNS, DHCP, correo, ficheros, BBDD), módem de cable e Internet/ISP.
- **Cables reales:** UTP directo y cruzado (regla MDI/MDI-X), consola rollover, fibra multimodo y monomodo LC, SC-LC, serie Smart Serial DCE/DTE (clock rate), coaxial F y DAC SFP+.
- **LEDs:** amarillo = encendido (parpadea al arrancar), verde = enlace / datos (parpadea con tráfico), rojo = sin comunicación (y te dice por qué).
- **Vista física** de cada equipo con sus puertos numerados como en el hardware real.
- **CLI tipo Cisco IOS/ASA:** modos, abreviaturas, `?`, Tab, historial, `| include`, `show` realistas, running/startup-config (si apagas sin guardar, se pierde).
- **Protocolos simulados:** ARP, tabla MAC, VLAN, trunk 802.1Q/DTP, voice VLAN, SVI, router-on-a-stick, rutas estáticas, OSPF, DHCP (router y servidor, relay), DNS, HTTP, NAT/PAT, ACL estándar y extendidas, firewall por niveles de seguridad, Wi-Fi WPA2 con cobertura, SSH/Telnet.
- **Campaña de 23 misiones** de fácil a difícil, con teoría, objetivos que se comprueban solos, pistas y solución paso a paso. Modo libre con guardado automático y exportar/importar.
- Tema claro / oscuro.

Sin dependencias ni compilación: HTML + CSS + JavaScript. Para probarlo en local: `python3 -m http.server` y abrir `http://localhost:8000`.
