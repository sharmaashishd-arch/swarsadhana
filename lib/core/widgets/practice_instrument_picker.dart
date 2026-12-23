import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../audio/practice_instruments.dart';
import '../audio/swar_player.dart';

class PracticeInstrumentPicker extends StatelessWidget {
  const PracticeInstrumentPicker({super.key});

  @override
  Widget build(BuildContext context) {
    final player = context.read<SwarPlayer>();
    return ListenableBuilder(
      listenable:
          Listenable.merge([player.instrument, player.changingInstrument]),
      builder: (context, _) {
        final busy = player.changingInstrument.value;
        final current = player.instrument.value;
        return InputDecorator(
          decoration: InputDecoration(
            labelText: 'Instrument',
            helperText: busy ? 'Loading instrument...' : null,
          ),
          child: DropdownButtonHideUnderline(
            child: DropdownButton<PracticeInstrument>(
              value: current,
              isExpanded: true,
              isDense: true,
              disabledHint: Text(current?.label ?? 'Unavailable'),
              items: [
                for (final voice in player.instruments)
                  DropdownMenuItem(value: voice, child: Text(voice.label)),
              ],
              onChanged: busy || current == null
                  ? null
                  : (voice) async {
                      if (voice == null) return;
                      try {
                        await player.setInstrument(voice);
                      } catch (_) {
                        if (!context.mounted) return;
                        ScaffoldMessenger.of(context).showSnackBar(
                          const SnackBar(
                            content: Text('Instrument could not load.'),
                          ),
                        );
                      }
                    },
            ),
          ),
        );
      },
    );
  }
}
