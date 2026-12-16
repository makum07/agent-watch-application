'use client';

import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { RefreshCw, Settings } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { useDismissAlert } from '../api/dismiss-alert';
import { useAlerts } from '../api/get-alerts';
import { AlertCard } from './alert-card';
import { ThresholdSettings } from './threshold-settings';

export function ThresholdAlerts() {
  const [showResolved, setShowResolved] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const queryClient = useQueryClient();
  const alertsQuery = useAlerts({ limit: 50 });
  const alerts = alertsQuery.data?.alerts ?? [];
  const activeCount = alertsQuery.data?.activeCount ?? 0;
  const loading = alertsQuery.isPending;
  const dismissAlert = useDismissAlert();

  // The threshold monitor pushes alert changes over the WebSocket.
  useEffect(() => {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);

    ws.onmessage = (e) => {
      try {
        const event = JSON.parse(e.data);
        if (
          event.type === 'threshold_alert_created' ||
          event.type === 'threshold_alert_updated'
        ) {
          queryClient.invalidateQueries({ queryKey: ['alerts'] });
        }
      } catch {
        /* ignore */
      }
    };

    return () => ws.close();
  }, [queryClient]);

  const active = alerts.filter((a) => a.status === 'active');
  const resolved = alerts.filter((a) => a.status !== 'active');

  return (
    <div className="mb-8">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <h2 className="text-base font-semibold">Threshold Alerts</h2>
          {activeCount > 0 && (
            <Badge variant="destructive" className="text-xs">
              {activeCount} active
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={() => setShowSettings((o) => !o)}
            className={cn(
              'p-1.5 rounded transition-colors',
              showSettings
                ? 'text-primary bg-primary/10'
                : 'text-muted-foreground hover:text-foreground hover:bg-muted',
            )}
            title="Configure thresholds"
          >
            <Settings className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => alertsQuery.refetch()}
            className="p-1.5 rounded text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
            title="Refresh alerts"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {showSettings && (
        <div className="mb-3">
          <ThresholdSettings onSaved={() => setShowSettings(false)} />
        </div>
      )}

      {loading ? (
        <div className="space-y-2">
          {[1, 2].map((i) => (
            <div
              key={i}
              className="h-20 rounded-lg bg-muted/30 animate-pulse"
            />
          ))}
        </div>
      ) : (
        <>
          {active.length > 0 && (
            <div className="space-y-2">
              {active.map((alert) => (
                <AlertCard
                  key={alert.id}
                  alert={alert}
                  onDismiss={(alertId) => dismissAlert.mutate({ alertId })}
                />
              ))}
            </div>
          )}

          {active.length === 0 && resolved.length === 0 && !showSettings && (
            <p className="text-sm text-muted-foreground py-2">
              No alerts — sessions are monitored every 30s against your
              configured thresholds.
            </p>
          )}

          {resolved.length > 0 && (
            <div className="mt-3">
              <button
                onClick={() => setShowResolved((o) => !o)}
                className="text-sm text-muted-foreground hover:text-foreground transition-colors"
              >
                {showResolved ? 'Hide' : 'Show'} resolved ({resolved.length})
              </button>
              {showResolved && (
                <div className="space-y-2 mt-2 opacity-60">
                  {resolved.map((alert) => (
                    <AlertCard key={alert.id} alert={alert} />
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
