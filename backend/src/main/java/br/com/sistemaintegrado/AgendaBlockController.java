package br.com.sistemaintegrado;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.SqlArrayValue;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/agenda-blocks")
class AgendaBlockController {
    private static final DateTimeFormatter MINUTE_FORMAT = DateTimeFormatter.ofPattern("HH:mm");
    private final JdbcClient db;

    AgendaBlockController(JdbcClient db) {
        this.db = db;
    }

    record BlockInput(@NotBlank @Size(max = 150) String title, LocalDate date,
                      @Min(1) @Max(7) Integer weekday, @NotNull Boolean allDay,
                      LocalTime startsAt, LocalTime endsAt,
                      List<@NotNull @Min(1) Long> roomIds) {}

    record Block(long id, String title, LocalDate date, Integer weekday, boolean allDay,
                 String startsAt, String endsAt, List<Long> roomIds) {}

    @GetMapping
    List<Block> list(@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date) {
        return db.sql("""
            SELECT id, title, block_date, weekday, all_day, starts_at, ends_at, room_ids
            FROM agenda_blocks
            WHERE CAST(:date AS date) IS NULL OR block_date = :date OR weekday = :weekday
            ORDER BY block_date NULLS LAST, weekday, starts_at NULLS FIRST, id
            """)
            .param("date", date)
            .param("weekday", date == null ? null : date.getDayOfWeek().getValue())
            .query(AgendaBlockController::row).list();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public Block create(@Valid @RequestBody BlockInput input) {
        return bind(db.sql("""
            INSERT INTO agenda_blocks (title, block_date, weekday, all_day, starts_at, ends_at, room_ids)
            VALUES (:title, :date, :weekday, :allDay, :startsAt, :endsAt, :roomIds)
            RETURNING id, title, block_date, weekday, all_day, starts_at, ends_at, room_ids
            """), input).query(AgendaBlockController::row).single();
    }

    @PatchMapping("/{id}")
    @Transactional
    public Block update(@PathVariable long id, @Valid @RequestBody BlockInput input) {
        return bind(db.sql("""
            UPDATE agenda_blocks
            SET title = :title, block_date = :date, weekday = :weekday,
                all_day = :allDay, starts_at = :startsAt, ends_at = :endsAt, room_ids = :roomIds
            WHERE id = :id
            RETURNING id, title, block_date, weekday, all_day, starts_at, ends_at, room_ids
            """), input).param("id", id).query(AgendaBlockController::row).optional()
            .orElseThrow(AgendaBlockController::missing);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(@PathVariable long id) {
        if (db.sql("DELETE FROM agenda_blocks WHERE id = :id").param("id", id).update() == 0) {
            throw missing();
        }
    }

    private JdbcClient.StatementSpec bind(JdbcClient.StatementSpec statement, BlockInput input) {
        if ((input.date() == null) == (input.weekday() == null)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Escolha uma data ou um dia da semana.");
        }
        var roomIds = input.roomIds() == null ? List.<Long>of() : input.roomIds().stream().distinct().sorted().toList();
        if (input.allDay() && !roomIds.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Bloqueios de dia inteiro valem para todas as salas.");
        }
        if (input.allDay()) {
            if (input.startsAt() != null || input.endsAt() != null) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Um bloqueio de dia inteiro dispensa horários.");
            }
        } else if (input.startsAt() == null || input.endsAt() == null
            || !input.endsAt().isAfter(input.startsAt())
            || input.startsAt().getSecond() != 0 || input.startsAt().getNano() != 0
            || input.endsAt().getSecond() != 0 || input.endsAt().getNano() != 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Informe dois horários válidos no mesmo dia, com o fim após o início.");
        }

        if (!roomIds.isEmpty()) {
            var activeRooms = db.sql("""
                SELECT id FROM rooms
                WHERE archived_at IS NULL AND id = ANY(:roomIds)
                ORDER BY id FOR SHARE
                """).param("roomIds", new SqlArrayValue("int8", roomIds.toArray())).query(Long.class).list();
            if (!activeRooms.equals(roomIds)) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Selecione apenas salas ativas.");
            }
        }

        return statement.param("roomIds", new SqlArrayValue("int8", roomIds.toArray())).param("title", input.title().strip()).param("date", input.date())
            .param("weekday", input.weekday()).param("allDay", input.allDay())
            .param("startsAt", input.startsAt()).param("endsAt", input.endsAt());
    }

    private static Block row(ResultSet rs, int rowIndex) throws SQLException {
        LocalTime startsAt = rs.getObject("starts_at", LocalTime.class);
        LocalTime endsAt = rs.getObject("ends_at", LocalTime.class);
        List<Long> roomIds;
        var sqlRoomIds = rs.getArray("room_ids");
        try {
            roomIds = Arrays.asList((Long[]) sqlRoomIds.getArray());
        } finally {
            sqlRoomIds.free();
        }
        return new Block(rs.getLong("id"), rs.getString("title"), rs.getObject("block_date", LocalDate.class),
            rs.getObject("weekday", Integer.class), rs.getBoolean("all_day"),
            startsAt == null ? null : startsAt.format(MINUTE_FORMAT),
            endsAt == null ? null : endsAt.format(MINUTE_FORMAT), roomIds);
    }

    private static ResponseStatusException missing() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "Bloqueio de agenda não encontrado.");
    }

    @ExceptionHandler(ResponseStatusException.class)
    ResponseEntity<Map<String, String>> rejected(ResponseStatusException failure) {
        return ResponseEntity.status(failure.getStatusCode()).body(Map.of("message", failure.getReason()));
    }
}
