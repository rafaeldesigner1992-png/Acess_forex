# indie:lang_version = 5
# BTC - marcador de entrada e saida para o terminal da Exness.
# NAO detecta o sinal: a Exness nao tem contratos em aberto. Informe o horario (Brasilia) da entrada avisada no TradingView.
from math import nan
from indie import indicator, param, plot, color


@indicator('BTC marcador 4h', overlay_main_pane=True)
@param.int('ano', default=2026, min=2026, max=2035)
@param.int('mes', default=1, min=1, max=12)
@param.int('dia', default=1, min=1, max=31)
@param.int('hora', default=10, min=0, max=23)
@plot.marker(title='Entrada', color=color.GREEN, text='COMPRA', position=plot.marker_position.BELOW)
@plot.marker(title='Saida', color=color.RED, text='SAIR', position=plot.marker_position.ABOVE)
def Main(self, ano, mes, dia, hora):
    # data -> segundos desde 1970 em UTC (Brasilia = UTC-3), feito aqui dentro para nao precisar de funcao auxiliar
    y = ano - 1 if mes <= 2 else ano
    era = y // 400
    yoe = y - era * 400
    mp = mes - 3 if mes > 2 else mes + 9
    doy = (153 * mp + 2) // 5 + dia - 1
    doe = yoe * 365 + yoe // 4 - yoe // 100 + doy
    dias = era * 146097 + doe - 719468
    entrada = dias * 86400 + (hora + 3) * 3600
    saida = entrada + 4 * 3600
    agora = self.time[0]
    antes = self.time[1]
    if agora > 100000000000:
        agora = agora / 1000
        antes = antes / 1000
    marca_entrada = self.low[0] if (antes < entrada and agora >= entrada) else nan
    marca_saida = self.high[0] if (antes < saida and agora >= saida) else nan
    return marca_entrada, marca_saida
