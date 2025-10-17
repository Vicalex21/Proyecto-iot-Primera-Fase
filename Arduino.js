// Variables globales
let port;
let reader;
let isConnected = false;
let chart;
let signalCount = 0;
let startTime = Date.now();
let DEBUG = true;

// Patrón SOS actualizado (en milisegundos)
const sosPattern = [
    // S - tres pulsos cortos (500ms)
    {type: 'high', duration: 500},
    {type: 'low', duration: 500},
    {type: 'high', duration: 500},
    {type: 'low', duration: 500},
    {type: 'high', duration: 500},
    {type: 'low', duration: 500},
    
    // O - tres pulsos largos (1000ms)
    {type: 'high', duration: 1000},
    {type: 'low', duration: 1000},
    {type: 'high', duration: 1000},
    {type: 'low', duration: 1000},
    {type: 'high', duration: 1000},
    {type: 'low', duration: 5000},
    
    // S - tres pulsos rápidos (100ms)
    {type: 'high', duration: 100},
    {type: 'low', duration: 100},
    {type: 'high', duration: 100},
    {type: 'low', duration: 100},
    {type: 'high', duration: 100},
    {type: 'low', duration: 100}
];

// Función de depuración
function debug(message) {
    if (DEBUG) {
        console.log(`[Debug ${new Date().toLocaleTimeString()}] ${message}`);
        const connectionInfo = document.getElementById('connectionInfo');
        if (connectionInfo) {
            connectionInfo.textContent = message;
        }
    }
}

// Conectar al Arduino
async function connectToArduino() {
    try {
        debug('Solicitando selección de puerto...');
        port = await navigator.serial.requestPort();
        debug('Puerto seleccionado, intentando abrir...');
        
        await port.open({ 
            baudRate: 9600,
            dataBits: 8,
            stopBits: 1,
            parity: "none",
            bufferSize: 255,
            flowControl: "none"
        });
        
        debug('Puerto abierto correctamente');

        const decoder = new TextDecoderStream();
        const inputStream = port.readable.pipeThrough(decoder);
        reader = inputStream.getReader();

        isConnected = true;
        updateConnectionStatus('connected');
        document.getElementById('connectButton').innerHTML = 
            '<i class="material-icons left">usb_off</i>Desconectar Arduino';
        
        readArduinoData();

    } catch (error) {
        debug(`Error de conexión: ${error.message}`);
        console.error('Error detallado:', error);
        updateConnectionStatus('disconnected');
    }
}

// Inicializar gráfico
function initializeChart() {
    const ctx = document.getElementById('signalChart').getContext('2d');
    chart = new Chart(ctx, {
        type: 'line',
        data: {
            labels: [],
            datasets: [{
                label: 'Señal SOS',
                data: [],
                borderColor: '#00bcd4',
                backgroundColor: 'rgba(0, 188, 212, 0.1)',
                stepped: true
            }]
        },
        options: {
            responsive: true,
            animation: false,
            scales: {
                y: {
                    min: -0.1,
                    max: 1.1,
                    ticks: {
                        callback: function(value) {
                            if (value === 1) return 'Alto';
                            if (value === 0) return 'Bajo';
                            return '';
                        }
                    }
                },
                x: {
                    ticks: {
                        maxTicksLimit: 10,
                        callback: function(value) {
                            const date = new Date(this.getLabelForValue(value));
                            return date.getSeconds() + '.' + date.getMilliseconds().toString().padStart(3, '0');
                        }
                    }
                }
            },
            plugins: {
                title: {
                    display: true,
                    text: 'Señal SOS en tiempo real'
                }
            }
        }
    });
}

// Actualizar el estado del LED y el patrón visual
function updateLEDState(isOn) {
    const icon = document.getElementById('led-icon');
    const text = document.getElementById('led-text');
    
    // Actualizar el ícono y texto
    icon.className = `material-icons large ${isOn ? 'on' : 'off'}`;
    text.textContent = isOn ? 'Señal Alta' : 'Señal Baja';
    
    // Actualizar el patrón visual
    updatePattern(isOn);
    
    // Actualizar el gráfico
    updateChart(isOn);
    
    if (isOn) {
        signalCount++;
        updateStats();
    }
}

// Actualizar el gráfico
function updateChart(isOn) {
    const now = new Date();
    chart.data.labels.push(now);
    chart.data.datasets[0].data.push(isOn ? 1 : 0);
    
    // Mantener los últimos 15 segundos de datos
    const timeWindow = 15000; // 15 segundos
    const cutoff = now.getTime() - timeWindow;
    
    while (chart.data.labels.length > 0 && chart.data.labels[0].getTime() < cutoff) {
        chart.data.labels.shift();
        chart.data.datasets[0].data.shift();
    }
    
    chart.update('none');
}

// Actualizar estadísticas
function updateStats() {
    const cycleTime = ((Date.now() - startTime) / 1000).toFixed(1);
    
    document.getElementById('signal-count').textContent = signalCount;
    document.getElementById('cycle-time').textContent = cycleTime + 's';
    
    // Actualizar el estado basado en el patrón
    let patternStatus = 'Normal';
    if (signalCount % 9 === 0) { // Un ciclo completo de SOS tiene 9 pulsos
        patternStatus = 'Ciclo Completo';
    }
    document.getElementById('signal-status').textContent = patternStatus;
}

// Actualizar el estado de conexión en la UI
function updateConnectionStatus(status) {
    const statusElement = document.getElementById('connection-status');
    if (statusElement) {
        statusElement.textContent = status === 'connected' ? 'Conectado' : 'Desconectado';
        statusElement.className = status;
    }
}

// Actualizar el patrón visual SOS
function updatePattern(isOn) {
    const pattern = document.getElementById('sos-pattern');
    if (!pattern) return;
    
    const elements = pattern.getElementsByTagName('span');
    const currentIndex = signalCount % 9;
    
    if (isOn) {
        elements[currentIndex].classList.add('active');
    } else {
        for (let i = 0; i < elements.length; i++) {
            if (i !== currentIndex) {
                elements[i].classList.remove('active');
            }
        }
    }
}

// Leer datos del Arduino
async function readArduinoData() {
    try {
        while (true) {
            const { value, done } = await reader.read();
            if (done) {
                reader.releaseLock();
                break;
            }
            
            // Procesar cada línea de datos
            const lines = value.split('\n');
            for (const line of lines) {
                if (line.trim()) {
                    const signal = parseInt(line.trim());
                    if (signal === 1 || signal === 0) {
                        updateLEDState(signal === 1);
                    }
                }
            }
        }
    } catch (error) {
        debug(`Error leyendo datos: ${error.message}`);
        updateConnectionStatus('disconnected');
    }
}

// Inicializar componentes de la interfaz
function initializeComponents() {
    // Inicializar el botón de conexión
    const connectButton = document.getElementById('connectButton');
    if (connectButton) {
        connectButton.addEventListener('click', async () => {
            if (!isConnected) {
                await connectToArduino();
            } else {
                try {
                    await reader.cancel();
                    await port.close();
                    isConnected = false;
                    updateConnectionStatus('disconnected');
                    connectButton.innerHTML = '<i class="material-icons left">usb</i>Conectar Arduino';
                    debug('Desconectado del Arduino');
                } catch (error) {
                    debug(`Error al desconectar: ${error.message}`);
                }
            }
        });
    }
}

// Configurar la conexión serial
function setupSerialConnection() {
    if (!navigator.serial) {
        debug('¡Web Serial API no soportada! Por favor, use Chrome o Edge.');
        const connectButton = document.getElementById('connectButton');
        if (connectButton) {
            connectButton.disabled = true;
            connectButton.title = 'Web Serial API no soportada en este navegador';
        }
        return;
    }
}

// Inicialización cuando el documento está listo
$(document).ready(function() {
    initializeComponents();
    initializeChart();
    setupSerialConnection();
});

